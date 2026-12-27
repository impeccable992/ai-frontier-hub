import { describe, expect, it, vi } from 'vitest';
import type { InboxItem, SourceConfig } from '../src/lib/types';
import { mergeInboxItems, parseFeedXml, runSniffWithFetcher } from '../scripts/sniff-lib.mjs';

const rssSource: SourceConfig = {
  id: 'openai-news',
  name: 'OpenAI Research & News',
  lab: 'OpenAI',
  type: 'rss',
  url: 'https://openai.com/news/',
  feedUrl: 'https://openai.com/news/rss.xml',
  track: 'frontier',
};

const atomSource: SourceConfig = {
  id: 'deepseek-github',
  name: 'DeepSeek GitHub Releases',
  lab: 'DeepSeek',
  type: 'github-releases',
  url: 'https://github.com/deepseek-ai',
  feedUrl: 'https://github.com/deepseek-ai/DeepSeek-R1/releases.atom',
  track: 'frontier',
};

describe('parseFeedXml', () => {
  it('parses RSS 2.0 <item> entries including CDATA titles and descriptions', () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <title>OpenAI News</title>
          <item>
            <title><![CDATA[Introducing Next-Gen Reasoning & Agentic Search]]></title>
            <link>https://openai.com/index/next-gen-reasoning/</link>
            <pubDate>Thu, 24 Dec 2026 15:30:00 GMT</pubDate>
            <description><![CDATA[<p>A deep dive into <strong>RLVR</strong> &amp; long-horizon tool use.</p>]]></description>
          </item>
          <item>
            <title>Structured Outputs Update</title>
            <link>https://openai.com/index/structured-outputs/</link>
            <pubDate>Mon, 21 Dec 2026 08:00:00 GMT</pubDate>
            <description>Reliable JSON Schema adherence for agent loops.</description>
          </item>
        </channel>
      </rss>`;

    const items: InboxItem[] = parseFeedXml(rssXml, rssSource);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Introducing Next-Gen Reasoning & Agentic Search',
      lab: 'OpenAI',
      sourceName: 'OpenAI Research & News',
      url: 'https://openai.com/index/next-gen-reasoning/',
      publishedAt: '2026-12-24',
      status: 'unread',
    });
    expect(items[0].summary).toContain('RLVR & long-horizon tool use.');
    expect(items[0].summary).not.toContain('<p>');
    expect(items[0].id).toBeTruthy();

    expect(items[1]).toMatchObject({
      title: 'Structured Outputs Update',
      url: 'https://openai.com/index/structured-outputs/',
      publishedAt: '2026-12-21',
      status: 'unread',
    });
  });

  it('parses Atom <entry> feeds with <link href="..."/> and CDATA summary/content', () => {
    const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>DeepSeek Releases</title>
        <entry>
          <id>tag:github.com,2008:Repository/123456/v2.5</id>
          <title><![CDATA[DeepSeek-R2 Technical Report & Weights]]></title>
          <link rel="alternate" type="text/html" href="https://github.com/deepseek-ai/DeepSeek-R1/releases/tag/v2.5" />
          <updated>2026-12-25T10:15:00Z</updated>
          <content type="html"><![CDATA[<div>MLA KV Cache compression + GRPO benchmarks.</div>]]></content>
        </entry>
      </feed>`;

    const items: InboxItem[] = parseFeedXml(atomXml, atomSource);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: 'DeepSeek-R2 Technical Report & Weights',
      lab: 'DeepSeek',
      sourceName: 'DeepSeek GitHub Releases',
      url: 'https://github.com/deepseek-ai/DeepSeek-R1/releases/tag/v2.5',
      publishedAt: '2026-12-25',
      summary: 'MLA KV Cache compression + GRPO benchmarks.',
      status: 'unread',
    });
  });
});

describe('mergeInboxItems', () => {
  it('deduplicates by url, preserves existing status (dismissed/promoted), and sorts newest publishedAt first', () => {
    const existing: InboxItem[] = [
      {
        id: 'existing-promoted',
        title: '已晋升情报',
        lab: 'OpenAI',
        sourceName: 'OpenAI Research & News',
        url: 'https://openai.com/index/promoted-post/',
        publishedAt: '2026-12-20',
        summary: '已晋升摘要',
        status: 'promoted',
      },
      {
        id: 'existing-dismissed',
        title: '已忽略情报',
        lab: 'DeepSeek',
        sourceName: 'DeepSeek GitHub Releases',
        url: 'https://github.com/deepseek-ai/dismissed',
        publishedAt: '2026-12-22',
        summary: '已忽略摘要',
        status: 'dismissed',
      },
    ];

    const incoming: InboxItem[] = [
      {
        id: 'incoming-dup-promoted',
        title: '重复抓取的已晋升情报',
        lab: 'OpenAI',
        sourceName: 'OpenAI Research & News',
        url: 'https://openai.com/index/promoted-post/',
        publishedAt: '2026-12-20',
        summary: '新摘要',
        status: 'unread',
      },
      {
        id: 'incoming-dup-dismissed',
        title: '重复抓取的已忽略情报',
        lab: 'DeepSeek',
        sourceName: 'DeepSeek GitHub Releases',
        url: 'https://github.com/deepseek-ai/dismissed',
        publishedAt: '2026-12-22',
        summary: '新摘要',
        status: 'unread',
      },
      {
        id: 'incoming-newest',
        title: '最新前沿动态',
        lab: 'OpenAI',
        sourceName: 'OpenAI Research & News',
        url: 'https://openai.com/index/brand-new/',
        publishedAt: '2026-12-26',
        summary: '全新摘要',
        status: 'unread',
      },
    ];

    const merged: InboxItem[] = mergeInboxItems(existing, incoming);
    expect(merged).toHaveLength(3);
    expect(merged.map((item) => item.publishedAt)).toEqual([
      '2026-12-26',
      '2026-12-22',
      '2026-12-20',
    ]);

    const promoted = merged.find((i) => i.url === 'https://openai.com/index/promoted-post/');
    const dismissed = merged.find((i) => i.url === 'https://github.com/deepseek-ai/dismissed');
    expect(promoted?.status).toBe('promoted');
    expect(dismissed?.status).toBe('dismissed');
  });
});

describe('runSniffWithFetcher', () => {
  it('tolerates throwing and non-200 feed sources while keeping healthy feeds and existing inbox entries', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const sources: SourceConfig[] = [
      rssSource,
      atomSource,
      {
        id: 'broken-http',
        name: 'Broken Feed 503',
        lab: 'TestLab',
        type: 'rss',
        url: 'https://broken.example.com',
        feedUrl: 'https://broken.example.com/rss.xml',
        track: 'frontier',
      },
      {
        id: 'no-feed-blog',
        name: 'Manual Blog Without RSS',
        lab: 'Anthropic',
        type: 'blog',
        url: 'https://www.anthropic.com/engineering',
        track: 'architecture',
      },
    ];

    const existingInbox: InboxItem[] = [
      {
        id: 'keep-me',
        title: '已有历史条目',
        lab: 'Anthropic',
        sourceName: 'Anthropic Engineering Blog',
        url: 'https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents',
        publishedAt: '2026-12-24',
        summary: '保留现有条目不被清空',
        status: 'unread',
      },
    ];

    const healthyRss = `<?xml version="1.0"?>
      <rss version="2.0"><channel>
        <item>
          <title>Healthy Feed Item</title>
          <link>https://openai.com/index/healthy-item/</link>
          <pubDate>Fri, 25 Dec 2026 12:00:00 GMT</pubDate>
          <description>Healthy summary text.</description>
        </item>
      </channel></rss>`;

    const fetcher = vi.fn(async (url: string) => {
      if (url === rssSource.feedUrl) {
        return { ok: true, status: 200, text: async () => healthyRss };
      }
      if (url === atomSource.feedUrl) {
        throw new Error('ECONNRESET timeout');
      }
      return { ok: false, status: 503, text: async () => 'Service Unavailable' };
    });

    const result = await runSniffWithFetcher(sources, existingInbox, fetcher);

    expect(result.items).toHaveLength(2);
    expect(result.items.some((i: InboxItem) => i.id === 'keep-me')).toBe(true);
    expect(result.items.some((i: InboxItem) => i.url === 'https://openai.com/index/healthy-item/')).toBe(true);
    expect(result.addedCount).toBe(1);
    expect(result.failedSources).toHaveLength(2);
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
