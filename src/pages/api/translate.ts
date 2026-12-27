import type { APIRoute } from 'astro';
import { checkAdminAuth } from '../../lib/server/auth';
import {
  isBaiduTranslateConfigured,
  translateArticleWithBaidu,
} from '../../lib/server/baidu-translate';
import {
  extractReadableArticle,
  isLlmConfigured,
  translateAndCommentArticle,
  type TranslatedArticleResult,
} from '../../lib/server/llm';
import { saveNoteToRepo } from '../../lib/server/persistence';
import type { TrackKey } from '../../lib/types';

export const prerender = false;

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const POST: APIRoute = async ({ request }) => {
  const auth = checkAdminAuth(request);
  if (!auth.ok) {
    return jsonResponse({ error: auth.reason ?? '未授权，请先输入管理员口令解锁。' }, 401);
  }

  const hasLlm = isLlmConfigured();
  const hasBaidu = isBaiduTranslateConfigured();

  if (!hasLlm && !hasBaidu) {
    return jsonResponse(
      {
        error:
          '未配置 LLM 或百度翻译密钥，请在 .env 或 Vercel 环境变量中配置 LLM_API_KEY 或 BAIDU_TRANSLATE_APP_ID / BAIDU_TRANSLATE_SECRET。',
      },
      503
    );
  }

  let body: {
    url?: string;
    title?: string;
    lab?: string;
    track?: TrackKey;
    rawSummary?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: '请求体 JSON 格式错误。' }, 400);
  }

  const targetUrl = String(body.url ?? '').trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return jsonResponse({ error: '请提供合法的 http(s) 文章链接。' }, 400);
  }

  const lab = String(body.lab ?? '').trim() || '综合';
  const track: TrackKey =
    body.track && ['frontier', 'domain', 'architecture', 'coding'].includes(body.track)
      ? body.track
      : 'frontier';

  let extractedTitle = String(body.title ?? '').trim();
  let extractedText = '';

  try {
    const pageRes = await fetch(targetUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; ai-frontier-hub/1.0; +https://github.com)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (pageRes.ok) {
      const html = await pageRes.text();
      const extracted = extractReadableArticle(html, extractedTitle);
      if (!extractedTitle) extractedTitle = extracted.title;
      extractedText = extracted.text;
    } else if (body.rawSummary) {
      extractedText = `（注：目标网页返回 HTTP ${pageRes.status}，以下基于 RSS 摘要进行翻译与点评）\n\n${body.rawSummary}`;
    } else {
      return jsonResponse(
        { error: `抓取原文失败（HTTP ${pageRes.status}），目标站点可能限制访问。` },
        502
      );
    }
  } catch (err) {
    if (body.rawSummary) {
      extractedText = `（注：目标网页抓取超时或不可达，以下基于 RSS 摘要进行翻译与点评）\n\n${body.rawSummary}`;
    } else {
      const msg = err instanceof Error ? err.message : '网络请求失败';
      return jsonResponse({ error: `抓取原文失败：${msg}` }, 502);
    }
  }

  if (extractedText.trim().length < 40) {
    if (body.rawSummary) {
      extractedText = `${extractedText}\n\n${body.rawSummary}`.trim();
    } else {
      return jsonResponse(
        { error: '抓取到的页面正文内容过短（可能为纯 JS 动态渲染页面），建议手动新建卡片或提供可访问链接。' },
        422
      );
    }
  }

  let translated: TranslatedArticleResult;
  let translator: 'llm' | 'baidu' = 'llm';
  let fallbackReason: string | undefined;

  if (hasLlm) {
    try {
      translated = await translateAndCommentArticle({
        title: extractedTitle || targetUrl,
        url: targetUrl,
        lab,
        rawText: extractedText,
      });
    } catch (llmErr) {
      const llmMessage = llmErr instanceof Error ? llmErr.message : 'LLM 调用异常';
      if (!hasBaidu) {
        return jsonResponse({ error: llmMessage }, 502);
      }
      fallbackReason = llmMessage;
      translator = 'baidu';
      try {
        translated = await translateArticleWithBaidu({
          title: extractedTitle || targetUrl,
          url: targetUrl,
          lab,
          rawText: extractedText,
          fallbackReason: llmMessage,
        });
      } catch (baiduErr) {
        const baiduMsg = baiduErr instanceof Error ? baiduErr.message : '百度翻译调用失败';
        return jsonResponse(
          { error: `LLM 失败（${llmMessage}），且自动降级百度翻译也失败（${baiduMsg}）。` },
          502
        );
      }
    }
  } else {
    translator = 'baidu';
    try {
      translated = await translateArticleWithBaidu({
        title: extractedTitle || targetUrl,
        url: targetUrl,
        lab,
        rawText: extractedText,
        fallbackReason: '未配置 LLM 密钥',
      });
    } catch (baiduErr) {
      const baiduMsg = baiduErr instanceof Error ? baiduErr.message : '百度翻译调用失败';
      return jsonResponse({ error: baiduMsg }, 502);
    }
  }

  try {
    const today = getLocalTodayIso();
    const notePayload = {
      title: translated.title,
      date: today,
      type: 'intel' as const,
      maturity: 'seedling' as const,
      track,
      labs: [lab],
      tags: translated.tags,
      summary: translated.summary,
      sourceUrl: targetUrl,
      published: false,
      body: translated.markdown,
    };

    const saved = await saveNoteToRepo(notePayload);

    return jsonResponse({
      ok: true,
      translator,
      fallbackReason,
      storage: saved.storage,
      commitUrl: saved.commitUrl,
      note: {
        id: saved.slug,
        ...notePayload,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '保存翻译笔记失败。';
    return jsonResponse({ error: message }, 500);
  }
};
