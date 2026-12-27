import { timingSafeEqual } from 'node:crypto';

export const ADMIN_COOKIE_NAME = 'hub_admin_passcode';

export interface AuthCheckResult {
  ok: boolean;
  mode: 'local-dev' | 'passcode' | 'unauthorized';
  requiresPasscode: boolean;
  reason?: string;
}

function readEnv(key: string): string {
  const fromProcess = typeof process !== 'undefined' ? process.env?.[key] : undefined;
  const fromMeta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
  return (fromProcess ?? fromMeta ?? '').trim();
}

export function getAdminPasscode(): string {
  return readEnv('ADMIN_PASSCODE');
}

export function isProductionRuntime(): boolean {
  return readEnv('NODE_ENV') === 'production' || Boolean(readEnv('VERCEL'));
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function parseCookie(cookieHeader: string | null, name: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

export function checkAdminAuth(request: Request): AuthCheckResult {
  const configured = getAdminPasscode();

  if (!configured) {
    if (isProductionRuntime()) {
      return {
        ok: false,
        mode: 'unauthorized',
        requiresPasscode: true,
        reason: '生产环境未配置 ADMIN_PASSCODE，已拒绝写入与 LLM 调用以保护密钥安全。',
      };
    }
    return {
      ok: true,
      mode: 'local-dev',
      requiresPasscode: false,
    };
  }

  const fromHeader = (request.headers.get('x-admin-passcode') ?? '').trim();
  const fromCookie = parseCookie(request.headers.get('cookie'), ADMIN_COOKIE_NAME);
  const candidate = fromHeader || fromCookie;

  if (candidate && safeEqual(candidate, configured)) {
    return {
      ok: true,
      mode: 'passcode',
      requiresPasscode: true,
    };
  }

  return {
    ok: false,
    mode: 'unauthorized',
    requiresPasscode: true,
    reason: '需要输入管理员口令解锁编辑与 AI 嗅探功能。',
  };
}

export function verifyPasscodeValue(candidate: string): boolean {
  const configured = getAdminPasscode();
  if (!configured) return !isProductionRuntime();
  return Boolean(candidate) && safeEqual(candidate.trim(), configured);
}
