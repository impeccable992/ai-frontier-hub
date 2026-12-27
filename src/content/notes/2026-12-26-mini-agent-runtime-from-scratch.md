---
title: "反 Vibe Coding 白盒实践：从零手写支持工具调用、重试与 Checkpoint 恢复的 Mini Agent Runtime"
date: "2026-12-26"
type: "note"
maturity: "budding"
track: "architecture"
labs: ["Anthropic"]
tags: ["FromScratch", "AgentRuntime", "状态机", "Checkpoint", "反VibeCoding", "Python"]
summary: "受 rohitg00/ai-engineering-from-scratch 与 Anthropic 简洁工程哲学启发，脱离 LangGraph/Dify 等黑盒框架，用纯 Python 拆解一个生产级最小 Agent 执行引擎的状态机、并发工具循环、容错重试与幂等断点恢复设计。"
published: false
relatedSkills: ["coding-l1-python-async", "coding-l2-structured-tool-loop", "coding-l3-checkpoint-recovery", "arch-l2-context-engineering"]
---

## 一、为什么要脱离框架「从零手写」Agent Runtime？

在 Vibe Coding 盛行的今天，用重型编排框架 10 分钟拼出一个 Demo 非常容易，但一旦进入真实生产环境就会迅速遭遇三重反噬：

1. **抽象泄漏（Leaky Abstraction）**：当多步工具循环卡死、Prompt Caching 莫名其妙未命中、或上下文突然超限时，黑盒框架内部层层封装的回调与隐式状态会让排查成本飙升。
2. **控制权丧失**：核心的 Token 预算熔断、单工具超时隔离、输出截断与崩溃后幂等恢复，本质上都是几十到几百行清晰的领域控制流，被框架接管后反而难以按业务精细定制。
3. **工程肌肉退化**：借鉴 `rohitg00/ai-engineering-from-scratch` 的白盒学习理念，只有亲手写过一次最小执行内核，你才能真正看穿所有上层 Agent 框架的本质——它们无非是 **「强类型状态 + 受控循环 + 工具调度 + 持久化检查点」** 的组合。

---

## 二、核心状态机与数据结构设计

拒绝用无类型的 `dict[str, Any]` 在函数间乱传，先用强类型定义清晰边界：

```python
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Literal

class RunStatus(str, Enum):
    RUNNING = "running"
    WAITING_APPROVAL = "waiting_approval"
    COMPLETED = "completed"
    FAILED = "failed"
    BUDGET_EXCEEDED = "budget_exceeded"

@dataclass(frozen=True, slots=True)
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]

@dataclass(frozen=True, slots=True)
class ToolResult:
    tool_call_id: str
    name: str
    ok: bool
    output: str          # 已做长度截断保护的文本输出
    error_type: Literal["none", "transient", "permanent", "timeout"] = "none"

@dataclass
class AgentState:
    run_id: str
    status: RunStatus = RunStatus.RUNNING
    step: int = 0
    messages: list[dict[str, Any]] = field(default_factory=list)
    total_input_tokens: int = 0
    total_output_tokens: int = 0
    dispatched_tool_ids: set[str] = field(default_factory=set)
```

### 状态流转不变量（Invariants）
- 任何时刻只能处于单一确定状态；
- `step` 严格单调递增，达到 `max_steps` 或 `max_cost_usd` 立即转为 `BUDGET_EXCEEDED` 并落盘；
- 所有外部依赖（`LLMClient`、`ToolRegistry`、`CheckpointStore`）均通过 `Protocol` 依赖注入，保证 100% 可做零 API 成本的白盒单元测试。

---

## 三、核心执行循环（Executor Loop）设计要点

一个健壮的最小执行循环必须显式处理 5 件事：

1. **前缀稳定（Cache-Friendly）**：`messages` 严格采用追加模式（Append-only），静态 System Prompt 与 Tool Schemas 固定在顶部，绝不在每轮动态篡改开头内容，最大化命中 Prompt Caching。
2. **并发工具分发与单点隔离**：当模型一轮吐出多个独立 `ToolCall` 时，使用 `asyncio.Semaphore` 限流 + `asyncio.gather(..., return_exceptions=True)` 并发执行，单个工具超时或报错转为结构化 `ToolResult(ok=False)` 回填给模型自我纠错，而非直接让整个 Agent 崩溃。
3. **错误分类与退避重试**：
   - **瞬态错误（Transient）**：HTTP 429 / 502 / 503 / 网络超时 → 带随机抖动的指数退避重试（如最多 3 次）。
   - **永久错误（Permanent）**：参数校验失败 / 权限不足 / 工具不存在 → 绝不无意义重试，直接将可执行的修正提示返回给模型。
4. **工具输出截断与外置（防 Context Rot）**：单次工具返回超过阈值（如 8,000 字符）时，将完整内容落盘到 artifact 文件，上下文中仅保留头部摘要 + 文件路径，防止一次查询撑爆窗口。
5. **显式终止条件**：模型返回无 `tool_calls` 的最终文本，或命中预算/步数/人工审批暂停条件时退出循环。

---

## 四、Checkpoint 断点恢复与非幂等副作用防护

生产中最容易被忽略的边界是**「工具已执行成功，但在写入 Checkpoint 前进程崩溃」**。如果重启后简单重跑该步骤，会导致重复发邮件、重复建单或重复扣款。

### 三层工程防护策略
1. **工具副作用分级**：每个注册工具必须显式声明 `side_effect: "read" | "idempotent_write" | "non_idempotent_write"`。
2. **预写日志 + 幂等键（Idempotency Key）**：
   - 调用写工具前，先将 `tool_call_id` 写入 `dispatched_tool_ids` 并原子落盘（SQLite 事务或临时文件 `fsync` + `rename`）。
   - 生成确定性幂等键 `f"{run_id}:{step}:{tool_call_id}"` 透传给下游工具接口。
3. **恢复期对账规则**：
   - `resume(run_id)` 加载最新 Checkpoint 时，若发现存在已标记 `dispatched` 但缺失 `ToolResult` 的 `non_idempotent_write` 工具，**禁止盲目自动重放**，而是将任务置为 `WAITING_APPROVAL` 提示人工或对账接口确认状态。

---

## 五、下一步实战检验

本笔记直接对应交互式评测挑战 [code-mini-agent-runtime-03](/eval/code-mini-agent-runtime-03)。后续需完成以下白盒验证用例：
- 用 `FakeLLMClient` 驱动 3 轮多工具并发调用的确定性回放测试；
- 模拟第 2 轮工具抛出 429 瞬态异常后退避重试成功；
- 模拟第 2 轮落盘后强制中断进程，通过 `resume(run_id)` 无缝接续到完成且不重复触发已执行工具。
