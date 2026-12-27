import type { APIRoute } from 'astro';
import {
  ADMIN_COOKIE_NAME,
  checkAdminAuth,
  isProductionRuntime,
  verifyPasscodeValue,
} from '../../lib/server/auth';
import { isBaiduTranslateConfigured } from '../../lib/server/baidu-translate';
import { getLlmConfig, isLlmConfigured } from '../../lib/server/llm';
import { getPersistenceMode } from '../../lib/server/persistence';

export const prerender = false;

function jsonResponse(payload: unknown, status = 200, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export const GET: APIRoute = async ({ request }) => {
  const auth = checkAdminAuth(request);
  const llm = getLlmConfig();

  return jsonResponse({
    authorized: auth.ok,
    requiresPasscode: auth.requiresPasscode,
    mode: auth.mode,
    reason: auth.reason,
    llmConfigured: isLlmConfigured(),
    llmModel: llm.model,
    llmProvider: llm.provider,
    baiduTranslateConfigured: isBaiduTranslateConfigured(),
    persistenceMode: getPersistenceMode(),
  });
};

export const POST: APIRoute = async ({ request }) => {
  let body: { passcode?: string } = {};
  try {
    body = (await request.json()) as { passcode?: string };
  } catch {
    return jsonResponse({ error: '请求体 JSON 格式错误。' }, 400);
  }

  const passcode = String(body.passcode ?? '').trim();
  if (!verifyPasscodeValue(passcode)) {
    return jsonResponse({ error: '管理员口令不正确，请重试。' }, 401);
  }

  const secureFlag = isProductionRuntime() ? '; Secure' : '';
  const cookie = `${ADMIN_COOKIE_NAME}=${encodeURIComponent(passcode)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secureFlag}`;

  return jsonResponse({ ok: true, message: '已解锁管理员编辑与 AI 嗅探权限。' }, 200, {
    'Set-Cookie': cookie,
  });
};

export const DELETE: APIRoute = async () => {
  const cookie = `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  return jsonResponse({ ok: true }, 200, { 'Set-Cookie': cookie });
};
