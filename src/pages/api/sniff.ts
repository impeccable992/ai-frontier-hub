import type { APIRoute } from 'astro';
import { runSniffWithFetcher } from '../../../scripts/sniff-lib.mjs';
import inboxRaw from '../../data/inbox.json';
import sourcesRaw from '../../data/sources.json';
import { checkAdminAuth } from '../../lib/server/auth';
import { enrichInboxWithZhTitles } from '../../lib/server/baidu-translate';
import { saveInboxToRepo } from '../../lib/server/persistence';
import type { InboxItem, SourceConfig } from '../../lib/types';

export const prerender = false;

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const auth = checkAdminAuth(request);
  if (!auth.ok) {
    return jsonResponse({ error: auth.reason ?? '未授权，请先输入管理员口令解锁。' }, 401);
  }

  let existingItems = inboxRaw as InboxItem[];
  try {
    const body = (await request.json().catch(() => ({}))) as { existingItems?: InboxItem[] };
    if (Array.isArray(body.existingItems) && body.existingItems.length > 0) {
      existingItems = body.existingItems;
    }
  } catch {
    // fallback to static inboxRaw
  }

  const sources = sourcesRaw as SourceConfig[];

  try {
    const { items, addedCount, failedSources } = await runSniffWithFetcher(
      sources,
      existingItems,
      (url: string) =>
        fetch(url, {
          headers: {
            'User-Agent': 'ai-frontier-hub-sniffer/1.0',
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          },
          signal: AbortSignal.timeout(10000),
        })
    );

    const warnings = failedSources.map(
      (f: { name: string; reason: string }) => `${f.name}: ${f.reason}`
    );
    const enrichedItems = await enrichInboxWithZhTitles(items as InboxItem[]);
    const persistResult = await saveInboxToRepo(enrichedItems);

    return jsonResponse({
      ok: true,
      addedCount,
      totalCount: enrichedItems.length,
      warnings,
      storage: persistResult.storage,
      commitUrl: persistResult.commitUrl,
      items: enrichedItems,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '执行前沿嗅探失败。';
    return jsonResponse({ error: message }, 500);
  }
};
