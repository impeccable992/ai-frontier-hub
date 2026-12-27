import type { APIRoute } from 'astro';
import { checkAdminAuth } from '../../lib/server/auth';
import { saveAuthorToRepo } from '../../lib/server/persistence';
import type { AuthorProfile } from '../../lib/types';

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

  let raw: Partial<AuthorProfile>;
  try {
    raw = (await request.json()) as Partial<AuthorProfile>;
  } catch {
    return jsonResponse({ error: '请求体 JSON 格式错误。' }, 400);
  }

  const name = String(raw.name ?? '').trim();
  const role = String(raw.role ?? '').trim();
  const bio = String(raw.bio ?? '').trim();

  if (!name) {
    return jsonResponse({ error: '昵称/姓名不能为空。' }, 400);
  }

  const focusAreas = Array.isArray(raw.focusAreas)
    ? raw.focusAreas.map((s) => String(s).trim()).filter(Boolean)
    : [];

  const author: AuthorProfile = {
    name,
    role: role || 'AI 研究与工程学习者',
    bio: bio || '持续追踪 AI 前沿技术与系统架构实践。',
    location: String(raw.location ?? '').trim() || undefined,
    focusAreas,
    links: {
      github: String(raw.links?.github ?? '').trim() || undefined,
      zhihu: String(raw.links?.zhihu ?? '').trim() || undefined,
      email: String(raw.links?.email ?? '').trim() || undefined,
      website: String(raw.links?.website ?? '').trim() || undefined,
    },
  };

  try {
    const saved = await saveAuthorToRepo(author);
    return jsonResponse({
      ok: true,
      author,
      storage: saved.storage,
      commitUrl: saved.commitUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '保存个人简介失败。';
    return jsonResponse({ error: message }, 500);
  }
};
