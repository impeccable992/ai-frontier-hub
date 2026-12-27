import { createHash } from 'node:crypto';
import type { InboxItem } from '../types';
import type { TranslatedArticleResult } from './llm';

export interface BaiduTranslateConfig {
  appId: string;
  secret: string;
  endpoint: string;
}

function readEnv(key: string): string {
  const fromProcess = typeof process !== 'undefined' ? process.env?.[key] : undefined;
  const fromMeta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
  return (fromProcess ?? fromMeta ?? '').trim();
}

export function getBaiduTranslateConfig(): BaiduTranslateConfig {
  return {
    appId: readEnv('BAIDU_TRANSLATE_APP_ID'),
    secret: readEnv('BAIDU_TRANSLATE_SECRET'),
    endpoint:
      readEnv('BAIDU_TRANSLATE_ENDPOINT') ||
      'https://fanyi-api.baidu.com/api/trans/vip/translate',
  };
}

export function isBaiduTranslateConfigured(): boolean {
  const cfg = getBaiduTranslateConfig();
  return Boolean(cfg.appId && cfg.secret);
}

export function buildBaiduSign(
  appId: string,
  query: string,
  salt: string,
  secret: string
): string {
  return createHash('md5').update(`${appId}${query}${salt}${secret}`, 'utf8').digest('hex');
}

export function chunkTextForBaidu(text: string, maxChars = 1600): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < para.length; i += maxChars) {
        chunks.push(para.slice(i, i + maxChars));
      }
      continue;
    }

    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = para;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

const BAIDU_ERROR_MAP: Record<string, string> = {
  '52001': '请求超时，请重试',
  '52002': '百度翻译系统错误',
  '52003': '未授权用户（请检查 BAIDU_TRANSLATE_APP_ID）',
  '54000': '必填参数为空',
  '54001': '签名错误（请检查 BAIDU_TRANSLATE_SECRET）',
  '54003': '访问频率受限（QPS 超限）',
  '54004': '百度翻译账户余额不足',
  '54005': '长文本请求过于频繁',
  '58000': '客户端 IP 非法（请在百度翻译控制台关闭或更新 IP 白名单）',
  '58002': '百度翻译服务当前已关闭',
};

export async function translateChunkWithBaidu(
  query: string,
  to = 'zh',
  from = 'auto'
): Promise<string> {
  const cfg = getBaiduTranslateConfig();
  if (!cfg.appId || !cfg.secret) {
    throw new Error('未配置百度翻译 BAIDU_TRANSLATE_APP_ID / BAIDU_TRANSLATE_SECRET。');
  }

  const salt = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const sign = buildBaiduSign(cfg.appId, query, salt, cfg.secret);

  const params = new URLSearchParams({
    q: query,
    from,
    to,
    appid: cfg.appId,
    salt,
    sign,
  });

  const res = await fetch(cfg.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`百度翻译接口返回 HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    error_code?: string;
    error_msg?: string;
    trans_result?: Array<{ src: string; dst: string }>;
  };

  if (data.error_code) {
    const desc = BAIDU_ERROR_MAP[data.error_code] ?? data.error_msg ?? '未知错误';
    throw new Error(`百度翻译失败（${data.error_code}）：${desc}`);
  }

  const lines = (data.trans_result ?? []).map((item) => item.dst).filter(Boolean);
  if (lines.length === 0) {
    throw new Error('百度翻译返回结果为空。');
  }
  return lines.join('\n\n');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildBaiduFallbackNote(input: {
  translatedTitle: string;
  translatedBody: string;
  lab: string;
  url: string;
  fallbackReason?: string;
}): TranslatedArticleResult {
  const plain = input.translatedBody.replace(/[#>*`\-\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const summary =
    plain.length > 110
      ? `${plain.slice(0, 110)}…`
      : plain || '由一手前沿信源抓取并通过百度翻译自动完成中文翻译。';

  const noteHeader = input.fallbackReason
    ? `> **自动降级说明**：当前 LLM 暂不可用（${input.fallbackReason}），已自动切换至 **百度翻译 API** 完成原文中文翻译。恢复 LLM 额度后可再补充 AI 深度点评，或直接在右侧编辑器中写下你的思考。\n\n`
    : '';

  const markdown = `${noteHeader}## 原文完整中文翻译

${input.translatedBody.trim()}

---

## 个人思考与工程点评（待补充）

- **核心技术增量**：本文推进了哪项能力边界？
- **工作关联启发**：对多智能体博弈 / 动态本体 / Agent 系统架构有什么直接借鉴？
- **待验证问题**：有哪些结论需要本地写 Demo 或基准测试验证？
- **一手原文链接**：[${input.url}](${input.url})`;

  return {
    title: input.translatedTitle,
    summary,
    tags: [input.lab || '前沿观察', '百度翻译', '原文精读'].filter(Boolean),
    markdown,
  };
}

export async function translateArticleWithBaidu(input: {
  title: string;
  url: string;
  lab: string;
  rawText: string;
  fallbackReason?: string;
}): Promise<TranslatedArticleResult> {
  // 限制最多 8 段（约 12,800 字符），兼顾全文完整度与 Vercel 60s 超时 + 百度 1 QPS 限制
  const chunks = chunkTextForBaidu(input.rawText, 1600).slice(0, 8);
  const translatedTitle = input.title.trim()
    ? await translateChunkWithBaidu(input.title.trim()).catch(() => input.title.trim())
    : '前沿文章中文译文';

  const translatedParts: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    // 遵守百度翻译标准版 1 QPS 频率限制
    await sleep(1050);
    const part = await translateChunkWithBaidu(chunks[i]);
    translatedParts.push(part);
  }

  return buildBaiduFallbackNote({
    translatedTitle,
    translatedBody: translatedParts.join('\n\n'),
    lab: input.lab,
    url: input.url,
    fallbackReason: input.fallbackReason,
  });
}

export function hasChineseChars(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/**
 * 利用百度翻译多行 1-to-1 返回特性，单次请求批量翻译多条英文标题（极快且省 QPS）
 */
export async function translateLinesWithBaidu(lines: string[]): Promise<string[]> {
  if (lines.length === 0) return [];
  const cfg = getBaiduTranslateConfig();
  if (!cfg.appId || !cfg.secret) {
    return lines;
  }

  const sanitized = lines.map((l) => l.replace(/\r?\n/g, ' ').trim());
  const query = sanitized.join('\n');
  const salt = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const sign = buildBaiduSign(cfg.appId, query, salt, cfg.secret);

  const params = new URLSearchParams({
    q: query,
    from: 'auto',
    to: 'zh',
    appid: cfg.appId,
    salt,
    sign,
  });

  const res = await fetch(cfg.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`百度批量翻译返回 HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    error_code?: string;
    error_msg?: string;
    trans_result?: Array<{ src: string; dst: string }>;
  };

  if (data.error_code) {
    const desc = BAIDU_ERROR_MAP[data.error_code] ?? data.error_msg ?? '未知错误';
    throw new Error(`百度批量翻译失败（${data.error_code}）：${desc}`);
  }

  const results = data.trans_result ?? [];
  return sanitized.map((orig, idx) => results[idx]?.dst?.trim() || orig);
}

/**
 * 为收件箱中缺少 titleZh 的英文条目自动补充中文标题（保留英文原标题）
 */
export async function enrichInboxWithZhTitles(items: InboxItem[]): Promise<InboxItem[]> {
  if (!isBaiduTranslateConfigured()) {
    return items;
  }

  const needIndices: number[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.titleZh && item.title && !hasChineseChars(item.title)) {
      needIndices.push(i);
    }
  }

  if (needIndices.length === 0) {
    return items;
  }

  const updated = items.map((item) => ({ ...item }));

  // 分批：每批最多 1500 字符或 20 条标题
  let batchIndices: number[] = [];
  let batchChars = 0;
  let batchCount = 0;

  const flushBatch = async () => {
    if (batchIndices.length === 0) return;
    if (batchCount > 0) {
      await sleep(1050);
    }
    const titles = batchIndices.map((idx) => updated[idx].title);
    try {
      const translated = await translateLinesWithBaidu(titles);
      batchIndices.forEach((itemIdx, pos) => {
        const zh = translated[pos]?.trim();
        if (zh && zh !== updated[itemIdx].title) {
          updated[itemIdx].titleZh = zh;
        }
      });
    } catch {
      // 标题批量翻译失败不应阻塞嗅探主流程
    }
    batchIndices = [];
    batchChars = 0;
    batchCount += 1;
  };

  for (const idx of needIndices) {
    const len = updated[idx].title.length + 1;
    if (batchIndices.length >= 20 || (batchIndices.length > 0 && batchChars + len > 1500)) {
      await flushBatch();
    }
    batchIndices.push(idx);
    batchChars += len;
  }
  await flushBatch();

  return updated;
}
