export interface LlmConfig {
  provider: 'openai' | 'anthropic';
  apiMode: 'auto' | 'chat_completions' | 'responses';
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TranslatedArticleResult {
  title: string;
  summary: string;
  tags: string[];
  markdown: string;
}

function readEnv(key: string): string {
  const fromProcess = typeof process !== 'undefined' ? process.env?.[key] : undefined;
  const fromMeta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
  return (fromProcess ?? fromMeta ?? '').trim();
}

export function getLlmConfig(): LlmConfig {
  const rawProvider = readEnv('LLM_PROVIDER').toLowerCase();
  const provider: 'openai' | 'anthropic' =
    rawProvider === 'anthropic' ? 'anthropic' : 'openai';
  const rawMode = readEnv('LLM_API_MODE').toLowerCase();
  const apiMode: 'auto' | 'chat_completions' | 'responses' =
    rawMode === 'responses'
      ? 'responses'
      : rawMode === 'chat_completions'
        ? 'chat_completions'
        : 'auto';
  const baseUrl = (readEnv('LLM_BASE_URL') || 'https://api.scnet.cn/api/llm/v1').replace(/\/+$/, '');
  const apiKey = readEnv('LLM_API_KEY');
  const model = readEnv('LLM_MODEL') || 'DeepSeek-V4.1-Flash';

  return { provider, apiMode, baseUrl, apiKey, model };
}

export function isLlmConfigured(): boolean {
  const cfg = getLlmConfig();
  return Boolean(cfg.apiKey && cfg.baseUrl && cfg.model);
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/gi, '&');
}

export function extractReadableArticle(
  html: string,
  fallbackTitle = ''
): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const rawTitle = (h1Match?.[1] ?? titleMatch?.[1] ?? fallbackTitle)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const title = decodeHtmlEntities(rawTitle) || fallbackTitle || '未命名文章';

  const articleMatch =
    html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ??
    html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ??
    html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  let body = articleMatch?.[1] ?? html;

  body = body
    .replace(/<(script|style|noscript|svg|iframe|nav|footer|aside|header)\b[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi, '\n\n## $2\n\n')
    .replace(/<(p|div|li|blockquote|tr|pre)\b[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const cleaned = decodeHtmlEntities(body)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n\n');

  const maxChars = 16000;
  const text =
    cleaned.length > maxChars
      ? `${cleaned.slice(0, maxChars)}\n\n[注：原文较长，已截断至前 ${maxChars} 字符]`
      : cleaned;

  return { title, text };
}

function mapHttpErrorToChinese(status: number, bodyText: string): string {
  if (status === 401) {
    return 'LLM 鉴权失败（401）：请检查 .env 中的 LLM_API_KEY 是否正确。';
  }
  if (status === 402) {
    return 'LLM 账户余额不足或模型需付费（402 Payment Required）：请充值或更换 .env 中的 LLM_MODEL / API Key。';
  }
  if (status === 404) {
    return 'LLM 接口或模型不存在（404）：请检查 LLM_BASE_URL 与 LLM_MODEL 名称。';
  }
  if (status === 429) {
    return 'LLM 请求触发限流（429）：请稍后重试。';
  }
  const snippet = bodyText.slice(0, 200).trim();
  return `LLM 调用失败（HTTP ${status}）${snippet ? `：${snippet}` : ''}`;
}

export async function callLlm(
  messages: ChatMessage[],
  options?: { temperature?: number; maxTokens?: number; timeoutMs?: number }
): Promise<string> {
  const cfg = getLlmConfig();
  if (!cfg.apiKey) {
    throw new Error('未配置 LLM_API_KEY，请在 .env 或 Vercel 环境变量中配置后再试。');
  }

  const timeoutMs = options?.timeoutMs ?? 52000;
  const temperature = options?.temperature ?? 0.3;
  const maxTokens = options?.maxTokens ?? 4096;

  if (cfg.provider === 'anthropic') {
    const systemPrompt = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const userMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const url = cfg.baseUrl.endsWith('/messages')
      ? cfg.baseUrl
      : `${cfg.baseUrl}/messages`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        temperature,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: userMessages,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(mapHttpErrorToChinese(res.status, errBody));
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (data.content ?? [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim();

    if (!text) {
      throw new Error('LLM 返回内容为空，请重试。');
    }
    return text;
  }

  // Standard OpenAI-compatible protocol (supports both /chat/completions and /responses)
  const callResponsesApi = async (): Promise<string> => {
    const endpoint = cfg.baseUrl.endsWith('/responses')
      ? cfg.baseUrl
      : `${cfg.baseUrl}/responses`;
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const userInput = messages
      .filter((m) => m.role !== 'system')
      .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content}`)
      .join('\n\n');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        ...(systemText ? { instructions: systemText } : {}),
        input: userInput,
        temperature,
        max_output_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(mapHttpErrorToChinese(res.status, errBody));
    }

    const data = (await res.json()) as {
      output_text?: string;
      output?: Array<{ content?: Array<{ text?: string }> }>;
    };
    const text =
      data.output_text?.trim() ||
      (data.output ?? [])
        .flatMap((item) => item.content ?? [])
        .map((c) => c.text ?? '')
        .join('\n')
        .trim();
    if (!text) {
      throw new Error('LLM Responses 接口返回内容为空，请检查模型配置后重试。');
    }
    return text;
  };

  if (cfg.apiMode === 'responses') {
    return callResponsesApi();
  }

  const endpoint = cfg.baseUrl.endsWith('/chat/completions')
    ? cfg.baseUrl
    : `${cfg.baseUrl}/chat/completions`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      temperature,
      max_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    if (cfg.apiMode === 'auto' && (res.status === 404 || res.status === 405)) {
      return callResponsesApi();
    }
    const errBody = await res.text().catch(() => '');
    throw new Error(mapHttpErrorToChinese(res.status, errBody));
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content) {
    throw new Error('LLM 返回内容为空，请检查模型配置后重试。');
  }
  return content;
}

export function parseTranslatedLlmOutput(
  raw: string,
  fallbackTitle: string
): TranslatedArticleResult {
  const titleMatch = raw.match(/^TITLE:\s*(.+)$/m);
  const summaryMatch = raw.match(/^SUMMARY:\s*(.+)$/m);
  const tagsMatch = raw.match(/^TAGS:\s*(.+)$/m);

  const title = titleMatch?.[1]?.trim() || fallbackTitle;
  const summary =
    summaryMatch?.[1]?.trim() ||
    '由一手前沿信源自动抓取并经 LLM 完整中文翻译与工程点评整理。';
  const tags = tagsMatch?.[1]
    ? tagsMatch[1]
        .split(/[,，、]/)
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 6)
    : ['前沿翻译', 'AI工程'];

  const bodyStart = raw.indexOf('---BODY---');
  const markdown =
    bodyStart !== -1
      ? raw.slice(bodyStart + '---BODY---'.length).trim()
      : raw
          .replace(/^TITLE:.*\n?/gm, '')
          .replace(/^SUMMARY:.*\n?/gm, '')
          .replace(/^TAGS:.*\n?/gm, '')
          .trim();

  return { title, summary, tags, markdown };
}

export async function translateAndCommentArticle(input: {
  title: string;
  url: string;
  lab: string;
  rawText: string;
}): Promise<TranslatedArticleResult> {
  const systemPrompt = `你是一位资深 AI 系统架构师兼技术翻译专家，服务于一名专注「LLM Agent、多智能体博弈、动态本体与反 Vibe Coding 系统架构」的 AI 硕士工程师。
请将用户提供的一手英文/中文前沿技术文章，高质量地转化为「原文完整中文翻译 + 文末深度思考与看法」的简体中文 Markdown 笔记。

严格按照以下输出格式返回（不要包裹在多余代码块中）：
TITLE: <精准的简体中文标题>
SUMMARY: <1-2 句高信息密度的简体中文核心摘要，不超过 120 字>
TAGS: <3-5 个英文逗号分隔的标签，如 Agent, Context Engineering, 系统架构>
---BODY---
## 原文完整中文翻译

（这里忠实、完整、流畅地翻译原文核心内容，保留原有小标题 ### 层级、要点列表、技术术语与关键数据，不省略重要论证过程；若原文已是中文，则进行结构化忠实整理并保留原文精髓。）

## AI 深度思考与工程点评

### 1. 核心技术增量与能力边界
（指出本文真正推进了什么边界，哪些是营销话术、哪些是扎实工程经验）

### 2. 对 Agent / 多智能体博弈 / 动态本体项目的启示
（结合实际工程落地，给出可借鉴的架构模式或避坑点）

### 3. 待验证问题与批判性思考
（提出 2-3 个值得后续动手验证或反向质疑的问题）`;

  const userPrompt = `来源实验室/作者：${input.lab || '综合'}
原始链接：${input.url}
原始标题：${input.title}

以下是抓取到的正文内容：
${input.rawText}`;

  const rawOutput = await callLlm(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { temperature: 0.25, maxTokens: 4096 }
  );

  return parseTranslatedLlmOutput(rawOutput, input.title);
}
