import { createHash } from 'node:crypto';

/**
 * 去除 XML 中的 CDATA 包裹
 * @param {string} raw
 * @returns {string}
 */
function unwrapCdata(raw) {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

/**
 * 解码常见 HTML/XML 实体
 * @param {string} text
 * @returns {string}
 */
function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

/**
 * 去除 HTML 标签并规整空白字符
 * @param {string} raw
 * @returns {string}
 */
function stripHtml(raw) {
  return decodeEntities(unwrapCdata(raw))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 将日期字符串规范为 YYYY-MM-DD
 * @param {string} rawDate
 * @returns {string}
 */
function normalizeDate(rawDate) {
  const fallback = new Date().toISOString().slice(0, 10);
  if (!rawDate || !rawDate.trim()) {
    return fallback;
  }
  const parsed = new Date(rawDate.trim());
  if (Number.isNaN(parsed.getTime())) {
    const match = rawDate.match(/\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : fallback;
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * 提取单个 XML 标签内容
 * @param {string} block
 * @param {string[]} tagNames
 * @returns {string}
 */
function extractTag(block, tagNames) {
  for (const tag of tagNames) {
    const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const match = block.match(regex);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return '';
}

/**
 * 提取 Atom <link href="..."/> 或普通 <link>...</link>
 * @param {string} block
 * @returns {string}
 */
function extractLink(block) {
  const linkTags = block.match(/<link\b[^>]*\/?>/gi) ?? [];
  let fallbackHref = '';

  for (const tag of linkTags) {
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) {
      continue;
    }
    const href = decodeEntities(hrefMatch[1].trim());
    if (/\brel\s*=\s*["']alternate["']/i.test(tag)) {
      return href;
    }
    if (!fallbackHref) {
      fallbackHref = href;
    }
  }

  if (fallbackHref) {
    return fallbackHref;
  }

  const textLink = extractTag(block, ['link', 'guid']);
  const cleaned = decodeEntities(unwrapCdata(textLink)).trim();
  return /^https?:\/\//i.test(cleaned) ? cleaned : '';
}

/**
 * 生成确定性收件箱条目 ID
 * @param {string} sourceId
 * @param {string} url
 * @param {string} publishedAt
 * @returns {string}
 */
function createInboxId(sourceId, url, publishedAt) {
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 10);
  const safeSource = String(sourceId || 'source').replace(/[^a-zA-Z0-9-_]/g, '-');
  return `inbox-${publishedAt}-${safeSource}-${hash}`;
}

/**
 * 裁剪摘要长度，避免写入过长文本
 * @param {string} text
 * @param {string} fallbackTitle
 * @returns {string}
 */
function buildSummary(text, fallbackTitle) {
  const cleaned = text.trim();
  if (!cleaned) {
    return `${fallbackTitle}（待进一步阅读与提炼）`;
  }
  if (cleaned.length <= 220) {
    return cleaned;
  }
  return `${cleaned.slice(0, 217).trimEnd()}...`;
}

/**
 * 解析 RSS 2.0 或 Atom XML 为标准 InboxItem 数组
 * @param {string} xml
 * @param {{ id: string; name: string; lab: string; url?: string }} source
 * @returns {Array<{
 *   id: string;
 *   title: string;
 *   lab: string;
 *   sourceName: string;
 *   url: string;
 *   publishedAt: string;
 *   summary: string;
 *   status: 'unread';
 * }>}
 */
export function parseFeedXml(xml, source) {
  if (!xml || typeof xml !== 'string') {
    return [];
  }

  const rssBlocks = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
  const atomBlocks =
    rssBlocks.length > 0
      ? []
      : [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((m) => m[1]);

  const blocks = rssBlocks.length > 0 ? rssBlocks : atomBlocks;
  const items = [];

  for (const block of blocks) {
    const rawTitle = extractTag(block, ['title']);
    const title = stripHtml(rawTitle);
    const url = extractLink(block);

    if (!title || !url) {
      continue;
    }

    const rawDate = extractTag(block, ['pubDate', 'published', 'updated', 'dc:date']);
    const publishedAt = normalizeDate(stripHtml(rawDate));
    const rawSummary = extractTag(block, ['description', 'summary', 'content:encoded', 'content']);
    const summary = buildSummary(stripHtml(rawSummary), title);

    items.push({
      id: createInboxId(source.id, url, publishedAt),
      title,
      lab: source.lab,
      sourceName: source.name,
      url,
      publishedAt,
      summary,
      status: 'unread',
    });
  }

  return items;
}

/**
 * 合并现有收件箱与新抓取条目：按 url 去重、保留既有状态，并按 publishedAt 倒序排列
 * @template {{ id: string; url: string; publishedAt: string; title: string; status: string }} T
 * @param {T[]} existing
 * @param {T[]} incoming
 * @returns {T[]}
 */
export function mergeInboxItems(existing, incoming) {
  const byUrl = new Map();

  for (const item of existing) {
    if (!item || !item.url) continue;
    const key = item.url.trim();
    byUrl.set(key, { ...item, url: key });
  }

  for (const item of incoming) {
    if (!item || !item.url) continue;
    const key = item.url.trim();
    if (byUrl.has(key)) {
      const prev = byUrl.get(key);
      // 保留既有的人工处理状态（promoted / dismissed / unread）与既有记录
      byUrl.set(key, {
        ...prev,
        status: prev.status,
      });
    } else {
      byUrl.set(key, { ...item, url: key });
    }
  }

  return Array.from(byUrl.values()).sort((a, b) => {
    const dateDiff = b.publishedAt.localeCompare(a.publishedAt);
    if (dateDiff !== 0) {
      return dateDiff;
    }
    return a.title.localeCompare(b.title);
  });
}

/**
 * 使用注入的 fetcher 批量嗅探所有配置了 feedUrl 的信源，单个源失败不中断整体流程
 * @param {Array<{ id: string; name: string; lab: string; feedUrl?: string; url: string }>} sources
 * @param {Array<any>} existingInbox
 * @param {(url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>} fetcher
 * @param {{ maxPerSource?: number }} [options]
 */
export async function runSniffWithFetcher(sources, existingInbox, fetcher, options = {}) {
  const maxPerSource = options.maxPerSource ?? 8;
  const feedSources = sources.filter((source) => Boolean(source.feedUrl));
  const incoming = [];
  const failedSources = [];
  let fetchedSourceCount = 0;

  for (const source of feedSources) {
    try {
      const response = await fetcher(source.feedUrl);
      if (!response || !response.ok) {
        const statusCode = response ? response.status : 'UNKNOWN';
        console.warn(`[嗅探警告] 信源「${source.name}」返回异常状态码 ${statusCode}，已跳过。`);
        failedSources.push({ id: source.id, name: source.name, reason: `HTTP ${statusCode}` });
        continue;
      }

      const xml = await response.text();
      const parsed = parseFeedXml(xml, source).slice(0, maxPerSource);
      incoming.push(...parsed);
      fetchedSourceCount += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[嗅探警告] 信源「${source.name}」抓取失败：${message}`);
      failedSources.push({ id: source.id, name: source.name, reason: message });
    }
  }

  const existingUrls = new Set(existingInbox.map((item) => item.url?.trim()).filter(Boolean));
  const merged = mergeInboxItems(existingInbox, incoming);
  const addedCount = merged.filter((item) => !existingUrls.has(item.url.trim())).length;

  return {
    items: merged,
    addedCount,
    fetchedSourceCount,
    failedSources,
  };
}
