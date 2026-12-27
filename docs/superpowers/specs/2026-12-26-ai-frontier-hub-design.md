# 个人 AI 前沿情报库、知识花园与能力评测平台 — 设计文档

- **日期**：2026-12-26
- **项目目录**：`e:\project\code\Frontier Research in ai`
- **选定方案**：方案 1 — Astro + React 交互岛屿（静态构建 + 云端托管）

---

## 1. 背景与核心意图（Intent & Why）

### 用户画像
- **背景**：人工智能专业硕士研究生，1.5 年 AI 应用开发经验，熟悉 CV、遥感、LLM 推理、RAG、Agent、多智能体协作、LangGraph、Dify。
- **当前工作焦点**：LLM Agent 设计与 AI 应用落地、AI 产品研发，重点面向**多智能体博弈**与**动态本体（Dynamic Ontology）**项目。
- **时间预算**：每天约 2 小时（每周约 14 小时）。

### 核心痛点与动机
1. **反 Vibe Coding 退化**：在 AI 辅助编程普及的背景下，依赖 LangGraph/Dify 拼装原型导致底层编码手感与**项目系统架构设计能力**变弱，需要刻意训练脱离框架的白盒实现与架构决策能力。
2. **对抗前沿掉队焦虑**：中美头部实验室（OpenAI、Anthropic、Meta、Google DeepMind 及国内 DeepSeek、Qwen、豆包 Seed、智谱、Kimi 等）迭代极快，单靠刷视频/资讯容易焦虑，需要结构化的「输入 → 拆解 → 实战 → 复盘」闭环。
3. **坚持与正反馈**：担心学习计划难以长期坚持，需要通过低摩擦的保底机制、可视化成长进度和与工作直接复用的实战评测来获得持续正反馈。

### 产品定位
- **主要定位**：个人 AI 前沿情报库 / 数字知识花园 + 能力自测与成长仪表盘（服务自己日常学习、定位当前水平、暴露薄弱环节）。
- **次要定位**：面向外部读者的个人技术博客（从日常笔记中精选高质量深度文章对外展示或同步分发）。

---

## 2. 目标、非目标与反目标

### 目标（Goals）
1. **高信噪比情报与知识花园**：用 Markdown/MDX 沉淀中美前沿实验室一手动态（含 Anthropic 经典工程博客系列、OpenAI/Meta/DeepMind 及国内 DeepSeek/Qwen/Seed/智谱/Kimi 等）、论文/视频精读与工作专题笔记，支持按实验室、学习主线、笔记成熟度（`🌱 观察` / `🌿 拆解` / `🌳 沉淀`）和内容类型检索筛选。
2. **交互式能力评测体系（方案 B）**：建立 4 维能力模型（L1–L5）、技能树、能力雷达图和交互式评测工作台；支持在网页内完成架构场景题/手写实战自检，一键生成标准化 AI 评审 Prompt，并可将 AI 返回的结构化评分 JSON 粘贴回网页实时更新能力雷达与成长记录。
3. **面向面试的高频八股与突击库**：内置 Python、Agent、AI 工程、LLM 原理四大方向的面试高频题库，支持“先思考再展开”的闪卡自测、面试官连环追问拆解、以及掌握度标记（不会 / 模糊 / 秒答）和复习过滤。
4. **全站毫秒级检索与多维反查**：支持 `Ctrl/Cmd + K` 全局中英文全文搜索（覆盖情报、笔记、博客、面试八股与评测题），配合多维标签筛选与技能树反查，确保学过的知识随时找得到。
5. **防放弃与正反馈机制**：首页提供 GitHub 式学习热力图（支持「15 分钟最低保底」一键打卡）、能力雷达变化与薄弱维度提示、前沿观点预测回溯日志。
6. **多端无缝访问与零运维部署**：通过 GitHub + Cloudflare Pages（兼容 Vercel / GitHub Pages）实现公网免费托管，家里电脑主力开发写作、公司电脑和手机随时浏览学习与答题。

### 非目标（Non-Goals）
- 不建设后端数据库、不实现用户注册/登录/鉴权系统。
- 不在服务端托管 LLM API Key 或提供公开的自动大模型调用接口（避免费用与安全风险）。
- 不做无节制的全网营销号爬虫（仅面向精选一手官方 RSS / Atom / GitHub Releases / 技术博客做可控触发式嗅探，且先进入待审核收件箱，不直接污染主知识库）。
- 不内置评论系统、会员付费墙或复杂 CMS 后台。

### 反目标（Anti-Goals）
- **高摩擦维护**：如果新增一条情报或记录一次评测需要改多处复杂代码或繁琐配置，导致用户不愿更新，则视为设计失败。
- **空洞的概念选择题**：评测如果只考记忆型单选/多选题，无法暴露“系统架构设计”和“脱离框架手写编码”的真实短板，则违背初衷。
- **普通博客模板化**：如果首页只是一堆按时间排列的文章列表，看不出“前沿情报雷达 + 能力评测仪表盘”的差异化价值，则视为未达标。

---

## 3. 备选方案与技术选型（Approaches）

在讨论阶段评估了 3 种可行路线：

| 方案 | 核心架构 | 权衡（优点 / 代价） | 结论 |
| :--- | :--- | :--- | :--- |
| **方案 1（选定）** | **Astro + React Islands + 静态云端托管** | ✅ 零运维零成本、Markdown 体验极佳、同时支持高自由度 React 交互评测工作台与可视化看板；⚠️ 无后端数据库，网页端新产生的评测/打卡记录先存于浏览器本地，需导出/粘贴 JSON 回 Git 仓库实现跨设备永久同步 | **已选定**（最契合 80% 知识沉淀 + 20% 深度交互评测，把精力留给学习本身） |
| 方案 2 | Next.js 全栈 + 数据库 + 后端直连 LLM API | ✅ 网页端点击提交即可自动调用大模型批改并入库；⚠️ 必须引入数据库、API 费用和登录鉴权，运维与安全心智过重 | 暂不采用（未来 Astro 亦可按需平滑开启 SSR 升级） |
| 方案 3 | VitePress / Quartz 文档框架 + 轻量组件 | ✅ 开箱即用最快；⚠️ 天生文档站形态，难以做出定制化的情报雷达与交互式评测工作台 | 放弃 |

---

## 4. 学习跟进体系与核心领域模型（已确认规则）

### 4.1 三条学习主线
1. **主线 A｜中美头部实验室与能力边界**（`frontier`）：OpenAI、Anthropic、Meta、Google DeepMind、DeepSeek、Qwen、豆包 Seed、智谱、Kimi。关注一手技术报告、System Card、工程博客与开源实现，核心回答：能力边界拓宽了什么、成本/延迟如何变化、对 Agent/本体项目有何影响。
2. **主线 B｜业务护城河专题**（`domain`）：**多智能体博弈**（通信协议、激励与博弈机制、涌现与死循环控制、仿真评估）与**动态本体**（Ontology/KG 与 LLM 结合、运行时 Schema 演化、记忆一致性与冲突消解）。
3. **主线 C｜系统架构与反 Vibe Coding 工程内功**（`architecture` & `coding`）：脱离 LangGraph/Dify 封装手写核心运行时（状态机、工具调用、中断恢复、事件总线、Eval Harness）以及高并发、解耦、容错、可观测性架构设计。

### 4.2 每日 2 小时节奏与 15 分钟保底
- **标准节奏（1:2:1）**：30 分钟情报降噪（记 1 条 `🌱 观察`）+ 60 分钟深度拆解或“限 AI 辅助”手写编码/画架构图 + 30 分钟结构化沉淀与评测复盘；周末精选 1 篇润色为可公开博客。
- **15 分钟保底机制**：忙碌日仅需完成“记录 1 条观察卡片”或“完成 1 道微评测/复盘”即可点亮当日热力图，防止断链放弃。

### 4.3 四维能力模型（L1–L5）
| 维度 Key | 名称 | 评测核心 |
| :--- | :--- | :--- |
| `coding` | 核心编码与底层实现 | 脱离高级框架白盒手写核心模块、代码健壮性与单元测试意识 |
| `architecture` | 系统架构设计 | 边界划分、并发与容错、可观测性 Tracing、可扩展性与 ADR 权衡 |
| `domain` | Agent / 博弈 / 动态本体深度 | 前沿方案 Trade-off 洞察、多智能体机制设计、动态本体建模与离线 Eval |
| `frontier` | 前沿判断与行业洞察 | 一手技术报告拆解质量、技术趋势预测与 3–6 个月回溯校准准确度 |

每个维度满分 5.0（对应 L1 入门 → L2 熟练应用 → L3 独立架构 → L4 复杂系统主导 → L5 前沿定义）。

---

## 5. 数据模型与评测同步闭环（关键约束）

为保证“纯静态托管 + 零摩擦更新 + 多端可用”，仓库内的静态文件是**唯一真相源（Single Source of Truth）**，浏览器 `localStorage` 作为**本地增量缓存层**。

### 5.1 仓库内容与数据文件结构
- `src/content/notes/`（Astro Content Collection，Markdown/MDX）：
  - Frontmatter 必需字段：`title`, `date`, `type`（`intel` 情报 | `note` 学习笔记 | `blog` 精选博客）, `maturity`（`seedling` 🌱 | `budding` 🌿 | `evergreen` 🌳）, `track`（`frontier` | `domain` | `architecture` | `coding`）, `labs`（数组，如 `["Meta", "OpenAI"]`）, `tags`（数组）, `summary`（简短摘要）。
  - 可选字段：`sourceUrl`（一手链接/视频链接）, `published`（布尔，标记是否展示在精选博客视角）, `relatedSkills`（关联技能节点 ID 数组）。
- `src/data/profile.json`：用户初始四维能力基线（`baseline`）及历史归档的评测结果列表（`records`）。
- `src/data/skills.json`：四维技能树节点定义（`id`, `dimension`, `level` L1-L5, `title`, `description`, `status`: `todo | learning | mastered`, `linkedChallenges`）。
- `src/data/challenges.json`：交互式评测题库（`id`, `title`, `dimension`, `difficulty` L2-L4, `type`: `architecture | coding | domain | frontier`, `estimatedMinutes`, `scenario`, `requirements`, `prompts` 分块作答引导, `rubric` 4 项评分细则与权重）。
- `src/data/predictions.json`：前沿预测与回溯日志（`id`, `date`, `topic`, `labs`, `claim`, `confidence`, `reviewDate`, `status`: `open | reviewed`, `outcome`, `calibrationScore`）。
- `src/data/activity.json`：已归档的每日学习活动记录（`date`, `minutes`, `mode`: `minimal | standard | deep`, `note`）。
- `src/data/interview.json`（或 `src/content/interview/*.md`）：面试高频八股题库（`id`, `category`: `python | agent | llm | ai-engineering`, `frequency`: `high | medium`, `question`, `keyPoints`, `answer`, `followUps` 面试官连环追问, `pitfalls` 常见踩坑, `relatedNotes`），搭配本地 `localStorage` 记录每题掌握状态（`unknown | fuzzy | mastered`）并支持导出同步。
- `src/data/sources.json`：精选一手信源配置表（Anthropic / OpenAI / Meta / DeepMind / DeepSeek / Qwen / Seed / 智谱 / Kimi / Simon Willison / Lil'Log 等的官方 RSS / Atom / GitHub Releases 入口）。
- `src/data/inbox.json`：嗅探到的候选前沿情报队列（`id`, `title`, `lab`, `sourceName`, `url`, `publishedAt`, `summary`, `status`: `unread | promoted | dismissed`），确保嗅探结果先经人工筛选再沉淀为主知识花园笔记。

### 5.3 自动前沿知识嗅探与更新工具链
1. **三种用户可控的嗅探触发方式**：
   - **本地命令 / 定时任务触发**：内置 `scripts/sniff.mjs`（`npm run sniff`），读取 `src/data/sources.json` 拉取一手 RSS/Atom/GitHub Releases 最新条目，自动去重后写入 `src/data/inbox.json`；配套 `.github/workflows/sniff-frontier.yml` 支持 GitHub Actions 按周定时执行（亦可在 Antigravity 中用 `/schedule` 定时触发）。
   - **网页按钮触发**：在 `/garden` 的「前沿嗅探收件箱（Inbox）」提供两个触发入口——① 一键直达 GitHub Actions `Run workflow` 按钮在云端触发新一轮嗅探并自动提交更新；② 一键复制标准化「AI 深度嗅探指令」粘贴给对话中的 AI 助手执行。
   - **自然语言触发**：用户直接向 AI 助手下达自然语言指令（如“帮我嗅探本周 Anthropic 和 DeepSeek 的最新技术动态”），AI 执行嗅探脚本并联网精读原文，直接生成 `🌱 观察` 笔记或更新 `inbox.json`。
2. **常规手动更新方式**：
   - 内置 `npm run new:note` 交互式脚手架，一键生成带完整 Frontmatter 的 Markdown 模板；同时完全兼容 VS Code / Obsidian 直接编辑 `src/content/`。
3. **参考项目理念吸收**：
   - 借鉴 **`xiaolincoder/CS-Base`**：笔记与面试八股突出「核心结论先行 + Mermaid 架构/流程图解 + 面试官连环追问」的高密度结构化表达，兼顾 AI 应用与底层工程基础。
   - 借鉴 **`rohitg00/ai-engineering-from-scratch`**：在 `/skills` 与 `/eval` 的“反 Vibe Coding 手写模块”中融入 From-Scratch 手写实战路径（如脱离框架从零手写 Mini Agent Loop、RAG 检索与 Rerank、Eval Harness 等）。

### 5.4 全站检索机制
1. **全局 `Ctrl/Cmd + K` 全文搜索**：支持中英文关键词对全站笔记、情报、面试八股与评测题的标题、正文及标签做毫秒级检索与高亮定位（静态构建索引，如 Pagefind 或轻量中文分词全文索引）。
2. **多维结构化筛选**：按实验室、主线、成熟度、面试分类、掌握状态组合过滤。
3. **技能树反查**：在 `/skills` 点击任意技能节点，直接关联展示对应的历史笔记、评测题与面试题。
4. **本地源码级检索**：纯 Markdown/JSON 档案，天然支持 VS Code / Obsidian 全文搜索。

### 5.2 评测闭环与本地/仓库数据合并规则
1. **合并展示**：前端读取仓库编译进静态包的 JSON 数据，与 `localStorage` 中的未归档增量记录按 `id` / `date` 去重合并，实时计算出当前的四维雷达分数、技能树进度和热力图。若存在未归档到 Git 的本地数据，页面顶部或同步面板给出轻量提示。
2. **四维分数计算规则**：
   - 每个维度的当前分值 = 当该维度尚无评测记录时取 `profile.json` 中的 `baseline`；有评测记录时，由 `baseline` 与该维度历次评测得分按近期加权（或最近 N 次平滑加权，避免单次低分剧烈抖动）动态计算，结果钳位在 `[1.0, 5.0]` 区间。
3. **交互式 AI Rubric 评测流**：
   - 用户在 `/eval/[id]` 页面按分块引导填写自己的架构设计方案/实现思路/复盘（自动保存草稿到 `localStorage`）。
   - 点击**「生成 AI 严苛评审 Prompt」**：前端自动拼接题目背景、用户作答内容、4 项 Rubric 评分细则，以及**强制要求 AI 输出严格 JSON 格式**的指令，一键复制到剪贴板。
   - 用户将 Prompt 发给任意常用 AI（如 Claude / Gemini / ChatGPT / 本地 Agent），拿到包含以下字段的 JSON：
     ```json
     {
       "challengeId": "arch-multi-agent-game-01",
       "date": "2026-12-26",
       "dimension": "architecture",
       "rubricScores": [
         { "criterion": "边界与分层", "score": 3.5, "comment": "..." }
       ],
       "overallScore": 3.6,
       "strengths": ["..."],
       "gaps": ["..."],
       "nextAction": "..."
     }
     ```
   - 用户在工作台点击**「导入 AI 评分 JSON」**粘贴提交：前端校验字段合法性（缺字段或范围异常给出清晰提示），校验通过后立即存入本地并刷新雷达图与薄弱项诊断。
4. **跨设备归档同步**：在同步面板提供**「一键复制/导出待归档 JSON」**（分别对应 `profile.json`、`activity.json`、`skills.json`、`predictions.json` 的增量或完整文件），用户粘贴回 Git 仓库（家里电脑或 GitHub 网页编辑器）并 `git push` 后，云端 30 秒重新构建，所有设备数据即刻一致。

---

## 6. 信息架构与核心页面

| 路由 | 页面名称 | 核心内容与交互 |
| :--- | :--- | :--- |
| `/` | **学习控制台（Command Center）** | 四维能力雷达图（显示当前分值与最弱项高亮）、近 16 周学习热力图 +「今日保底打卡」按钮、推荐的下一道评测题、最新中美实验室情报动态（3–5 条）与精选博客入口 |
| `/garden` | **前沿情报与知识花园** | 顶部「前沿嗅探收件箱（Inbox）」抽屉/面板（展示最近嗅探到的一手新动态、支持一键触发 GitHub Actions 云端嗅探或复制 AI 嗅探指令、标记已读/忽略）；下方多维筛选栏（实验室 / 学习主线 / 成熟度 `🌱🌿🌳` / 类型 `情报·笔记·博客`）+ 前端即时关键词搜索 |
| `/garden/[slug]` | **笔记/博客详情页** | 优雅的 Markdown/代码/Mermaid 或数学公式阅读排版、文章元信息（成熟度、来源链接、关联技能）、目录导航、以及「一键复制纯净 Markdown（便于分发公众号/知乎）」按钮 |
| `/skills` | **能力图谱与技能树** | 按 4 个维度展开 L1–L5 技能节点，展示当前掌握比例；支持在本地点击切换节点状态（待学/学习中/已掌握）并导出同步，点击节点可跳转关联评测题或笔记 |
| `/eval` | **交互式评测中心** | 两个子视图：① **实战评测题库**（按维度/难度/完成状态筛选，展示历史得分趋势与薄弱项汇总）；② **前沿预测回溯日志**（查看/新增技术预测、到期打分校准） |
| `/eval/[id]` | **评测答题工作台** | 左侧题目场景、约束条件与 4 项 Rubric 标准；右侧分块 Markdown 作答区（自动存草稿）、一键生成 AI 评审 Prompt、粘贴导入 AI 评分 JSON、以及历史评测报告展示 |
| `/interview` | **面试八股与突击库** | 按 Python / Agent / LLM / AI 工程分类筛选；支持“闪卡自测模式”（默认折叠答案先思考再展开核心得分点、连环追问与避坑指南）、掌握度标记（不会 / 模糊 / 秒答）与“仅看待复习”过滤 |
| `/plan` | **学习计划与信源雷达** | 固化每日 2 小时节奏与 15 分钟保底规则、中美头部实验室一手信源目录（含 Anthropic 经典工程博客必读清单、OpenAI/Meta/DeepMind 及国内 DeepSeek/Qwen/Seed/智谱/Kimi 官方入口）、以及家里/公司多端同步与内容更新工具说明 |

---

## 7. 初始种子内容（开箱即用，非空壳）

首版交付时需预置真实、贴合用户背景的初始内容，方便用户上线当天即可开始使用：
1. **初始能力基线**：贴合 1.5 年 AI 应用开发 + 硕士背景（例如：`domain: 3.2`, `frontier: 3.0`, `coding: 2.6`, `architecture: 2.5`，明确标出可由用户随时调整）。
2. **4 篇高质量起始笔记**：
   - `🌱 观察`：基于用户提供的视频线索，记录 **Meta & OpenAI 2027 自我升级循环与雪崩式突破观察**（带核心议题拆解与待验证问题）。
   - `🌿 拆解`：**中美头部实验室能力边界追踪框架**（OpenAI / Anthropic / Meta vs DeepSeek / Qwen / Seed / 智谱 / Kimi 对比观察维度模板）。
   - `🌿 拆解`：**脱离 LangGraph/Dify：最小可用 Agent Runtime 的状态机与事件循环设计**（反 Vibe Coding 架构笔记）。
   - `🌱 观察`：**多智能体博弈与动态本体的结合点：运行时 Schema 演化与一致性挑战**。
3. **5 道首批评测题**（覆盖 4 个维度）：
   - 架构题 1：设计支持 50+ 智能体并发博弈与状态回滚的仿真编排系统。
   - 架构题 2：面向动态本体（Dynamic Ontology）的增量演化与冲突消解架构设计。
   - 编码题 3（反 Vibe Coding）：不借助 LangGraph/Dify，白盒手写支持工具调用、重试与 Checkpoint 恢复的 Mini Agent Executor（附验收自查清单）。
   - 专题题 4：为多智能体博弈系统设计一套可量化的离线 Eval 基准（评估策略收敛、幻觉传播与成本边界）。
   - 前沿题 5：对比 Anthropic Agent 工程范式与国内开源推理模型（DeepSeek/Qwen）在长程任务中的成本与架构权衡。
4. **初始技能树**：每个维度 4–5 个关键节点（共 16–20 个），覆盖 L1–L5 关键里程碑。
5. **2 条初始前沿预测**：如关于 2027 AI 自我研发闭环落地程度、动态本体/长记忆成为 Agent 标配的预测样例。
6. **16–20 道首批面试高频八股题**：覆盖 Python（GIL/asyncio/内存与并发）、LLM（Attention/KV Cache/PagedAttention/GRPO/量化）、Agent（ReAct/Context Engineering/MCP/状态机与多智能体容错/Eval）、AI 应用工程（RAG 混合检索与 Rerank/幻觉控制/动态本体），每题均含核心得分点与面试官连环追问。
7. **Anthropic 等一手经典信源清单**：在 `/plan` 预置 Anthropic Engineering 必读经典（如 *Building effective agents*、*Multi-agent research system*、*Contextual Retrieval*、*Effective context engineering for AI agents*）及 OpenAI、Meta、DeepMind、DeepSeek、Qwen、Seed、智谱、Kimi 官方一手入口。

---

## 8. 部署与多端打通方案

- **托管平台**：首选 **Cloudflare Pages**（免费、支持绑定 GitHub 私有/公开仓库、`git push` 自动构建上线，国内访问友好；同时保持纯静态输出，可无缝切换 Vercel 或 GitHub Pages）。
- **多端工作流**：
  - **家里电脑（主力）**：本地 VS Code / Obsidian 编写 Markdown 笔记与代码复现，本地运行预览，`git push` 后 30 秒全网更新。
  - **公司电脑 / 手机**：直接访问公网 URL 浏览笔记、查阅情报、在评测工作台答题或保底打卡；若需同步数据，直接通过 GitHub 网页版编辑对应 JSON/Markdown 文件，或导出增量 JSON 回家一键合并。

---

## 9. 留给实现者（Builder）决定的部分

以下细节交由后续实现计划与开发阶段自主决定，无需反复确认：
- **视觉设计系统**：具体色板、字体搭配、间距与卡片动效（原则：克制、高信息密度、极客研究感，支持清晰的暗色/亮色主题或默认精致主题）。
- **可视化实现方式**：能力雷达图和热力图采用轻量自定义 SVG 实现或成熟轻量图表库（优先保证打包体积小、响应式清晰）。
- **前端工程细节**：组件目录划分、Tailwind CSS 配置、Markdown 插件配置、以及针对数据合并、分值计算与 JSON Schema 校验的单元测试框架选型（如 Vitest）。
