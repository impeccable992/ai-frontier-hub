# AI 前沿研究情报库、知识花园与能力评测平台

面向 AI 工程与前沿研究学习者的个人数字知识花园、能力雷达评测工作台与面试突击库。
基于 **Astro 5 + React 19 + Tailwind CSS v4 + Vercel Serverless（混合服务端架构）** 构建：内容页全静态秒开，编辑/新建卡片、前端一键嗅探与 LLM 全文翻译点评运行在服务端 API 路由中，密钥零暴露。

---

## 一、核心功能全景

| 页面路由 | 模块名称 | 核心能力 |
| :--- | :--- | :--- |
| `/` | **学习控制台** | 四维能力雷达图（`核心编码` / `系统架构` / `专题深度` / `前沿判断`，L1–L5）、16 周学习热力图、今日「15 分钟保底 / 2 小时标准」一键打卡、短板诊断与推荐下一道评测题 |
| `/garden` | **前沿情报与知识花园** | 支持**新建卡片文章**、**每张卡片双栏沉浸式编辑与实时预览**、多维筛选（实验室/主线/成熟度 `🌱🌿🌳`/类型）；顶部集成**前沿嗅探收件箱（Inbox）**，支持**前端一键嗅探一手信源**、**粘贴任意 URL 或点击条目调用 LLM 生成「原文完整中文翻译 + 文末 AI 深度思考与工程点评」** |
| `/garden/[slug]` | **笔记详情阅读器** | 目录导航、一手来源链接、关联能力节点跳转、**一键编辑此文**、**一键复制纯净 Markdown（发公众号/知乎）** |
| `/eval` & `/eval/[id]` | **交互式实战评测工作台** | 涵盖多智能体博弈、动态本体、脱离框架 From-Scratch 手写等实战题；分块作答自动存草稿 → 一键生成 AI 严苛 Rubric 评审 Prompt → 粘贴 AI 返回的评分 JSON 校验入库并更新雷达图；内置「前沿预测回溯日志」 |
| `/skills` | **四维能力图谱** | 20 个 L1–L5 能力节点，点击切换掌握状态，并反查关联笔记、评测题与面试题 |
| `/interview` | **面试闪卡突击库** | 覆盖 Python / LLM / Agent / AI 工程的高频真题（默认折叠先思考再展开：核心得分点 + 详细解析 + 面试官连环追问 + 避坑指南），支持标记 `不会 / 模糊 / 秒答` 与待复习过滤 |
| `/plan` | **计划与信源雷达** | 每日 2 小时节奏（1:2:1）与 15 分钟保底规则、Anthropic 工程经典必读清单与中美头部实验室一手信源入口 |
| 全局 `Ctrl/Cmd + K` | **零延迟全站全文检索** | 0ms 瞬开，支持中英文混合全文检索（笔记、面试八股、评测题、技能节点） |

---

## 二、快速启动（本地开发）

### 1. 环境要求
- **Node.js 20+**（推荐 Node 24+，本仓库嗅探与服务端均使用原生 `fetch`）
- **Git**

### 2. 安装依赖
```bash
npm install
```
> 若国内网络访问默认 npm 源较慢，可使用镜像：
> `npm install --registry=https://registry.npmmirror.com`

### 3. 配置环境变量 `.env`
复制 `.env.example` 为 `.env`（`.env` 已加入 `.gitignore`，**绝不会被提交到 Git**）：

```bash
cp .env.example .env
```

环境变量说明：

| 变量名 | 必填场景 | 说明 |
| :--- | :--- | :--- |
| `LLM_PROVIDER` | 本地 & 线上 | 协议类型：`openai`（默认，兼容 DeepSeek / Qwen / Kimi / GLM / OpenRouter / 自建中转）或 `anthropic` |
| `LLM_BASE_URL` | 本地 & 线上 | 接口地址，例如 `https://api.scnet.cn/api/llm/v1` |
| `LLM_API_KEY` | 本地 & 线上 | 你的 LLM API Key（仅服务端读取，前端不可见） |
| `LLM_MODEL` | 本地 & 线上 | 模型名称，例如 `DeepSeek-V4.1-Flash`、`Qwen4-Max`、`GLM-5.4` |
| `BAIDU_TRANSLATE_APP_ID` | 可选（推荐） | 百度翻译 APP ID。当 LLM 未配置或返回 `402/401/429`/超时等异常时，自动降级为百度翻译完成全文中文翻译 |
| `BAIDU_TRANSLATE_SECRET` | 可选（推荐） | 百度翻译密钥（与 `BAIDU_TRANSLATE_APP_ID` 配对使用） |
| `ADMIN_PASSCODE` | **线上必填** / 本地可选 | 管理员口令（建议 8 位以上）。本地留空时免密直接编辑；线上用于保护编辑、新建、嗅探和 LLM 翻译接口，防止公网访客盗刷额度 |
| `GITHUB_TOKEN` | **线上必填** / 本地留空 | GitHub Fine-grained PAT（仅授予本仓库 `Contents: Read and write` 权限）。线上保存卡片或嗅探结果时自动 Commit 到仓库 |
| `GITHUB_OWNER` | **线上必填** / 本地留空 | 你的 GitHub 用户名 |
| `GITHUB_REPO` | **线上必填** / 本地留空 | 仓库名（例如 `ai-frontier-hub`） |
| `GITHUB_BRANCH` | 线上可选 | 目标分支，默认 `main` |

### 4. 启动本地服务
```bash
npm run dev
```
启动后浏览器访问：**`http://localhost:4321`**。

---

## 三、哪台机器对应哪些功能？（多端分工对照表）

这个网站**不是部署在家里电脑上**，而是通过 GitHub + Vercel 托管在公网云端（免费 Hobby 版即可），**家里电脑不需要开机**，公司电脑和手机随时打开网址就能使用。

| 设备 / 环境 | 访问方式 | 支持的功能 | 数据落在哪里？ |
| :--- | :--- | :--- | :--- |
| **家里电脑（主力开发机）** | 本地 `npm run dev` (`http://localhost:4321`) 或公网域名 | 全部功能：写 Markdown 笔记、双栏编辑器新建/编辑、前端嗅探 + LLM 全文翻译点评、CLI 脚本（`npm run sniff` / `npm run new:note`）、代码开发与手写训练 | 本地 `npm run dev` 下编辑/翻译直接写入本地 `src/content/notes/*.md` 与 `src/data/inbox.json`；执行 `git push` 后约 30 秒公网同步更新 |
| **公司电脑（无环境/轻量办公）** | 浏览器直接打开 Vercel 公网网址 | 浏览全部知识花园、刷 `/interview` 面试闪卡、做 `/eval` 实战评测、每日 15 分钟保底打卡；**输入一次 `ADMIN_PASSCODE` 解锁后，也能直接在网页里新建/编辑卡片和一键触发 LLM 嗅探翻译** | 网页端新建/编辑的卡片通过服务端自动 Commit 回 GitHub（并立刻在浏览器本地回显，无需等 30 秒）；打卡/评测/技能树增量存本地浏览器，点顶部 **Sync** 导出即可同步 |
| **手机 / 平板** | 浏览器直接打开 Vercel 公网网址 | 通勤刷面试八股闪卡、阅读已翻译的中文前沿长文、点一下「今日 15 分钟保底打卡」、查看收件箱新动态 | 同上 |
| **Vercel 云端** | 绑定 GitHub 仓库自动构建 | 托管静态页面 + 运行 `/api/auth`、`/api/notes`、`/api/sniff`、`/api/translate` 服务端接口（最长 60s 超时） | 读取 Vercel 控制台配置的环境变量，将新文章与收件箱 Commit 回 GitHub |
| **GitHub Actions（可选定时）** | 仓库 Actions 页面 | 按周定时或手动点击 `Run workflow` 自动执行 `npm run sniff` 更新收件箱 | 自动 Commit `src/data/inbox.json` 到仓库 |

---

## 四、数据如何多端同步？

系统中的数据分为两类，各有最省心的同步路径：

### 1. 情报花园文章（新建 / 编辑 / LLM 翻译收录）—— **全自动同步**
- **本地 `npm run dev`**：点击保存后，直接写入磁盘 `src/content/notes/<slug>.md`；你顺手 `git add . && git commit && git push`，Vercel 30 秒自动上线。
- **公网 Vercel**：输入管理员口令解锁后，点击保存或「AI 翻译并收录」→ 服务端调用 GitHub Contents API 直接向仓库提交一个新的 Commit → Vercel 监听到 Commit 后约 30 秒自动重建上线；**同时前端会把刚保存的文章缓存在浏览器本地，页面立刻显示最新内容，不需要干等 30 秒**。

### 2. 评测记录、热力图打卡、技能树进度、面试掌握度 —— **Sync 面板一键归档**
- 这些高频交互数据默认实时保存在当前浏览器的 `localStorage` 中，零延迟响应。
- 当浏览器中有尚未归档到 Git 仓库的本地记录时，导航栏右侧的 **「同步」** 按钮会显示红点/数字提示。
- 点击 **「同步」** 打开导出抽屉，一键复制或下载合并好的 `profile.json` / `activity.json` / `skills.json` / `predictions.json`，替换仓库 `src/data/` 下对应文件（在家里提交，或在公司直接打开 GitHub 网页版粘贴提交）并推送，所有设备的仪表盘即刻完全一致。

---

## 五、公网部署到 Vercel（保姆级步骤）

1. **推送代码到 GitHub**：
   - 在 GitHub 创建一个私有或公开仓库（例如 `ai-frontier-hub`）。
   - 将本地分支合并到 `main` 并推送：
     ```bash
     git checkout main
     git merge feat/ai-frontier-hub
     git remote add origin https://github.com/<你的用户名>/<仓库名>.git
     git push -u origin main
     ```
2. **创建 GitHub Fine-grained PAT（用于线上自动保存文章）**：
   - 打开 GitHub `Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token`。
   - Repository access 仅勾选你刚创建的 `ai-frontier-hub` 仓库。
   - Repository permissions 中仅将 **`Contents`** 设为 **`Read and write`**，生成并复制 Token。
3. **在 Vercel 导入项目**：
   - 登录 [Vercel](https://vercel.com)，点击 **Add New → Project**，导入你的 GitHub 仓库。
   - Framework Preset 自动识别为 **Astro**（构建命令 `npm run build`，无需手改输出目录，`@astrojs/vercel` 适配器会自动接管）。
4. **在 Vercel 项目 Settings → Environment Variables 填入环境变量**：
   - `LLM_PROVIDER` = `openai`
   - `LLM_BASE_URL` = 你的模型接口地址
   - `LLM_API_KEY` = 你的有效 API Key
   - `LLM_MODEL` = 你的模型名（如 `DeepSeek-V4.1-Flash`）
   - `ADMIN_PASSCODE` = 你自定义的管理员口令（例如 `MyAIHub2026!`）
   - `GITHUB_TOKEN` = 第 2 步生成的 Token
   - `GITHUB_OWNER` = 你的 GitHub 用户名
   - `GITHUB_REPO` = 你的仓库名
   - `GITHUB_BRANCH` = `main`
5. 点击 **Deploy**，约 30 秒即可获得公网地址（推荐在 Vercel Domains 中绑定一个自定义域名，国内访问更稳定）。

---

## 六、常用命令速查

```bash
npm run dev       # 启动本地开发服务器 (http://localhost:4321)，含全部前端与服务端 API
npm run build     # 生产环境构建（Astro 静态页 + Vercel Serverless API 函数）
npm run check     # TypeScript 严格类型检查 (tsc --noEmit)
npm test          # 运行全部 Vitest 单元测试
npm run sniff     # 本地命令行嗅探一手 RSS/Atom/GitHub Releases 到 src/data/inbox.json
npm run new:note  # 本地命令行交互式新建 Markdown 笔记模板
```

---

## 七、常见问题排查

- **调用前端「AI 翻译并收录」提示 `402 Payment Required`**：说明 `.env` 中配置的第三方 LLM 账户余额不足或该模型需充值，请充值或更换为可用模型/Key 后重启 `npm run dev`（或更新 Vercel 环境变量并重新部署）。
- **调用提示 `401 invalid_api_key`**：请检查 `.env` 中的 `LLM_API_KEY` 是否包含 `sk-` 前缀或是否已过期。
- **线上点击保存提示需要口令**：在页面顶部或编辑器报错条中输入你在 Vercel 环境变量里设置的 `ADMIN_PASSCODE` 解锁一次，浏览器会通过 `HttpOnly` Cookie 记住 30 天。
