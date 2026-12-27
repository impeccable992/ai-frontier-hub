import type { APIRoute } from 'astro';
import { checkAdminAuth } from '../../lib/server/auth';
import {
  deleteNoteFromRepo,
  saveNoteToRepo,
  type NoteSavePayload,
} from '../../lib/server/persistence';
import type { MaturityLevel, NoteType, TrackKey } from '../../lib/types';

export const prerender = false;

const VALID_TYPES = new Set<NoteType>(['intel', 'note', 'blog']);
const VALID_MATURITY = new Set<MaturityLevel>(['seedling', 'budding', 'evergreen']);
const VALID_TRACKS = new Set<TrackKey>(['frontier', 'domain', 'architecture', 'coding']);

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

  let raw: Partial<NoteSavePayload>;
  try {
    raw = (await request.json()) as Partial<NoteSavePayload>;
  } catch {
    return jsonResponse({ error: '请求体 JSON 格式不正确。' }, 400);
  }

  const title = String(raw.title ?? '').trim();
  const summary = String(raw.summary ?? '').trim();
  const body = String(raw.body ?? '').trim();

  if (!title) {
    return jsonResponse({ error: '文章标题不能为空。' }, 400);
  }
  if (!body) {
    return jsonResponse({ error: '文章正文不能为空。' }, 400);
  }

  const type: NoteType = VALID_TYPES.has(raw.type as NoteType)
    ? (raw.type as NoteType)
    : 'note';
  const maturity: MaturityLevel = VALID_MATURITY.has(raw.maturity as MaturityLevel)
    ? (raw.maturity as MaturityLevel)
    : 'seedling';
  const track: TrackKey = VALID_TRACKS.has(raw.track as TrackKey)
    ? (raw.track as TrackKey)
    : 'frontier';
  const date =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date.trim())
      ? raw.date.trim()
      : getLocalTodayIso();

  const labs = Array.isArray(raw.labs)
    ? raw.labs.map((s) => String(s).trim()).filter(Boolean)
    : ['综合'];
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((s) => String(s).trim()).filter(Boolean)
    : ['前沿观察'];
  const relatedSkills = Array.isArray(raw.relatedSkills)
    ? raw.relatedSkills.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const sourceUrl =
    typeof raw.sourceUrl === 'string' && raw.sourceUrl.trim()
      ? raw.sourceUrl.trim()
      : undefined;

  const payload: NoteSavePayload = {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined,
    title,
    date,
    type,
    maturity,
    track,
    labs: labs.length > 0 ? labs : ['综合'],
    tags: tags.length > 0 ? tags : ['前沿观察'],
    summary: summary || body.replace(/[#>*`\-\n]+/g, ' ').trim().slice(0, 100),
    sourceUrl,
    published: Boolean(raw.published),
    relatedSkills,
    body,
  };

  try {
    const saved = await saveNoteToRepo(payload);
    return jsonResponse({
      ok: true,
      storage: saved.storage,
      commitUrl: saved.commitUrl,
      note: {
        id: saved.slug,
        title: payload.title,
        date: payload.date,
        type: payload.type,
        maturity: payload.maturity,
        track: payload.track,
        labs: payload.labs,
        tags: payload.tags,
        summary: payload.summary,
        sourceUrl: payload.sourceUrl,
        published: Boolean(payload.published),
        body: payload.body,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '保存文章失败。';
    return jsonResponse({ error: message }, 500);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const auth = checkAdminAuth(request);
  if (!auth.ok) {
    return jsonResponse({ error: auth.reason ?? '未授权，请先输入管理员口令解锁。' }, 401);
  }

  let id = '';
  try {
    const body = (await request.json()) as { id?: string };
    id = String(body.id ?? '').trim();
  } catch {
    const url = new URL(request.url);
    id = (url.searchParams.get('id') ?? '').trim();
  }

  if (!id) {
    return jsonResponse({ error: '缺少要删除的文章标识（id）。' }, 400);
  }

  try {
    const result = await deleteNoteFromRepo(id);
    return jsonResponse({
      ok: true,
      id: result.slug,
      storage: result.storage,
      commitUrl: result.commitUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '删除文章失败。';
    return jsonResponse({ error: message }, 500);
  }
};
