import { describe, expect, it } from 'vitest';
import {
  countArticleWords,
  mergeNotesWithOverrides,
  type EditableNoteItem,
} from '../src/lib/note-overrides';
import {
  buildBaiduFallbackNote,
  buildBaiduSign,
  chunkTextForBaidu,
} from '../src/lib/server/baidu-translate';
import {
  extractReadableArticle,
  parseTranslatedLlmOutput,
} from '../src/lib/server/llm';
import {
  generateNoteSlug,
  sanitizeSlug,
  serializeNoteMarkdown,
} from '../src/lib/server/persistence';

describe('server persistence helpers', () => {
  it('serializes frontmatter and markdown body cleanly', () => {
    const md = serializeNoteMarkdown({
      title: 'Anthropic 上下文工程拆解',
      date: '2026-12-27',
      type: 'intel',
      maturity: 'seedling',
      track: 'frontier',
      labs: ['Anthropic'],
      tags: ['Context Engineering', 'Agent'],
      summary: '拆解上下文压缩与工具设计原则',
      sourceUrl: 'https://www.anthropic.com/engineering',
      published: false,
      body: '## 原文完整中文翻译\n\n测试正文。',
    });

    expect(md).toContain('title: "Anthropic 上下文工程拆解"');
    expect(md).toContain('date: "2026-12-27"');
    expect(md).toContain('labs: ["Anthropic"]');
    expect(md).toContain('sourceUrl: "https://www.anthropic.com/engineering"');
    expect(md).toContain('## 原文完整中文翻译');
  });

  it('generates safe deterministic slugs and rejects empty slugs', () => {
    expect(generateNoteSlug('2026-12-27', 'Building Effective Agents!')).toBe(
      '2026-12-27-building-effective-agents'
    );
    expect(generateNoteSlug('2026-12-27', '纯中文标题测试')).toMatch(/^2026-12-27-note-/);
    expect(sanitizeSlug('2026-12-27-my-note.md')).toBe('2026-12-27-my-note');
    expect(() => sanitizeSlug('   ')).toThrow();
  });
});

describe('server llm helpers', () => {
  it('extracts clean article title and readable text from HTML', () => {
    const html = `
      <html>
        <head><title>Ignored Nav Title</title><style>.x{color:red}</style></head>
        <body>
          <nav>Home | About</nav>
          <article>
            <h1>Effective Context Engineering</h1>
            <p>Context is a finite resource for LLM agents.</p>
            <script>alert('xss')</script>
          </article>
          <footer>Copyright 2026</footer>
        </body>
      </html>
    `;
    const extracted = extractReadableArticle(html, 'Fallback');
    expect(extracted.title).toBe('Effective Context Engineering');
    expect(extracted.text).toContain('Context is a finite resource');
    expect(extracted.text).not.toContain('alert');
    expect(extracted.text).not.toContain('Copyright 2026');
  });

  it('parses structured LLM translation output with title, summary, tags, and body', () => {
    const raw = `TITLE: Anthropic 智能体上下文工程指南
SUMMARY: 本文系统阐述如何在长程任务中管理有限上下文窗口。
TAGS: Anthropic, Context Engineering, Agent
---BODY---
## 原文完整中文翻译

上下文是稀缺资源。

## AI 深度思考与工程点评

值得引入多智能体博弈系统。`;

    const parsed = parseTranslatedLlmOutput(raw, 'Fallback');
    expect(parsed.title).toBe('Anthropic 智能体上下文工程指南');
    expect(parsed.summary).toContain('有限上下文窗口');
    expect(parsed.tags).toEqual(['Anthropic', 'Context Engineering', 'Agent']);
    expect(parsed.markdown).toContain('## 原文完整中文翻译');
    expect(parsed.markdown).toContain('## AI 深度思考与工程点评');
  });
});

describe('baidu translate fallback helpers', () => {
  it('computes standard MD5 sign per Baidu Translate API spec', () => {
    const sign = buildBaiduSign('2015063000000001', 'apple', '1435660288', '12345678');
    expect(sign).toBe('f89f9594663708c1605f3d736d01d2d4');
  });

  it('chunks long multi-paragraph text within maxChars', () => {
    const text = ['第一段内容。'.repeat(20), '第二段内容。'.repeat(20), '第三段内容。'.repeat(20)].join('\n\n');
    const chunks = chunkTextForBaidu(text, 150);
    expect(chunks.length).toBe(3);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(150);
    }
  });

  it('builds structured fallback note with Chinese translation and reflection template', () => {
    const note = buildBaiduFallbackNote({
      translatedTitle: '构建高效智能体',
      translatedBody: '智能体系统应当优先使用可组合的简单模式。',
      lab: 'Anthropic',
      url: 'https://www.anthropic.com/engineering/building-effective-agents',
      fallbackReason: 'LLM 账户余额不足（402）',
    });

    expect(note.title).toBe('构建高效智能体');
    expect(note.markdown).toContain('自动降级说明');
    expect(note.markdown).toContain('百度翻译 API');
    expect(note.markdown).toContain('## 原文完整中文翻译');
    expect(note.markdown).toContain('## 个人思考与工程点评（待补充）');
  });
});

describe('note overrides & reading stats helpers', () => {
  it('filters deleted note IDs and applies overrides cleanly', () => {
    const base: EditableNoteItem[] = [
      {
        id: 'n1',
        title: '旧标题',
        date: '2026-12-26',
        type: 'note',
        maturity: 'seedling',
        track: 'frontier',
        labs: ['Anthropic'],
        tags: ['Agent'],
        summary: 's1',
        published: false,
        body: 'hello',
      },
      {
        id: 'n2',
        title: '待删除',
        date: '2026-12-27',
        type: 'intel',
        maturity: 'seedling',
        track: 'frontier',
        labs: ['Meta'],
        tags: ['AI'],
        summary: 's2',
        published: true,
        body: 'delete me',
      },
    ];

    const merged = mergeNotesWithOverrides(
      base,
      {
        n1: { ...base[0], title: '新标题', published: true },
      },
      ['n2']
    );

    expect(merged.map((n) => n.id)).toEqual(['n1']);
    expect(merged[0].title).toBe('新标题');
    expect(merged[0].published).toBe(true);
  });

  it('estimates CJK and English word count and reading minutes', () => {
    const stats = countArticleWords('这是一段用于测试中英文混合字数统计的 LLM Agent 架构文本。'.repeat(20));
    expect(stats.words).toBeGreaterThan(400);
    expect(stats.minutes).toBeGreaterThanOrEqual(2);
  });
});
