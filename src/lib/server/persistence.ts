import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { AuthorProfile, InboxItem, MaturityLevel, NoteType, TrackKey } from '../types';

export interface NoteSavePayload {
  id?: string;
  title: string;
  date: string;
  type: NoteType;
  maturity: MaturityLevel;
  track: TrackKey;
  labs: string[];
  tags: string[];
  summary: string;
  sourceUrl?: string;
  published?: boolean;
  relatedSkills?: string[];
  body: string;
}

export interface SaveResult {
  slug: string;
  storage: 'local-fs' | 'github';
  commitUrl?: string;
}

function readEnv(key: string): string {
  const fromProcess = typeof process !== 'undefined' ? process.env?.[key] : undefined;
  const fromMeta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
  return (fromProcess ?? fromMeta ?? '').trim();
}

export function getPersistenceMode(): 'github' | 'local-fs' {
  const hasGithub = Boolean(
    readEnv('GITHUB_TOKEN') && readEnv('GITHUB_OWNER') && readEnv('GITHUB_REPO')
  );
  if (hasGithub && (readEnv('VERCEL') || readEnv('NODE_ENV') === 'production')) {
    return 'github';
  }
  return 'local-fs';
}

export function generateNoteSlug(date: string, title: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : new Date().toISOString().slice(0, 10);

  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48)
    .replace(/^-|-$/g, '');

  const suffix = ascii || `note-${Date.now().toString(36)}`;
  return `${safeDate}-${suffix}`;
}

export function sanitizeSlug(rawId: string): string {
  const cleaned = rawId
    .trim()
    .replace(/\.md$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!cleaned) {
    throw new Error('无效的笔记标识（slug）。');
  }
  return cleaned;
}

function yamlString(value: string): string {
  return JSON.stringify(value.replace(/\r\n/g, '\n').trim());
}

function yamlStringArray(items: string[]): string {
  if (items.length === 0) return '[]';
  return `[${items.map((item) => yamlString(item)).join(', ')}]`;
}

export function serializeNoteMarkdown(note: NoteSavePayload): string {
  const labs = note.labs.map((s) => s.trim()).filter(Boolean);
  const tags = note.tags.map((s) => s.trim()).filter(Boolean);
  const relatedSkills = (note.relatedSkills ?? []).map((s) => s.trim()).filter(Boolean);

  const lines: string[] = [
    '---',
    `title: ${yamlString(note.title)}`,
    `date: ${yamlString(note.date)}`,
    `type: ${yamlString(note.type)}`,
    `maturity: ${yamlString(note.maturity)}`,
    `track: ${yamlString(note.track)}`,
    `labs: ${yamlStringArray(labs.length > 0 ? labs : ['综合'])}`,
    `tags: ${yamlStringArray(tags.length > 0 ? tags : ['前沿观察'])}`,
    `summary: ${yamlString(note.summary)}`,
  ];

  if (note.sourceUrl && note.sourceUrl.trim()) {
    lines.push(`sourceUrl: ${yamlString(note.sourceUrl.trim())}`);
  }
  lines.push(`published: ${note.published ? 'true' : 'false'}`);
  if (relatedSkills.length > 0) {
    lines.push(`relatedSkills: ${yamlStringArray(relatedSkills)}`);
  }

  lines.push('---', '', note.body.replace(/\r\n/g, '\n').trim(), '');
  return lines.join('\n');
}

async function commitFileToGithub(
  repoRelativePath: string,
  content: string,
  commitMessage: string
): Promise<string | undefined> {
  const token = readEnv('GITHUB_TOKEN');
  const owner = readEnv('GITHUB_OWNER');
  const repo = readEnv('GITHUB_REPO');
  const branch = readEnv('GITHUB_BRANCH') || 'main';

  if (!token || !owner || !repo) {
    throw new Error(
      '线上环境未配置 GITHUB_TOKEN / GITHUB_OWNER / GITHUB_REPO，无法自动 Commit 到仓库。'
    );
  }

  const encodedPath = repoRelativePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'ai-frontier-hub',
  };

  let existingSha: string | undefined;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (getRes.ok) {
    const existing = (await getRes.json()) as { sha?: string };
    existingSha = existing.sha;
  } else if (getRes.status !== 404) {
    const txt = await getRes.text().catch(() => '');
    throw new Error(`读取 GitHub 文件状态失败（HTTP ${getRes.status}）：${txt.slice(0, 160)}`);
  }

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: commitMessage,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!putRes.ok) {
    const txt = await putRes.text().catch(() => '');
    throw new Error(`写入 GitHub 仓库失败（HTTP ${putRes.status}）：${txt.slice(0, 180)}`);
  }

  const putData = (await putRes.json()) as { commit?: { html_url?: string } };
  return putData.commit?.html_url;
}

export async function saveNoteToRepo(payload: NoteSavePayload): Promise<SaveResult> {
  const slug = payload.id
    ? sanitizeSlug(payload.id)
    : generateNoteSlug(payload.date, payload.title);
  const markdown = serializeNoteMarkdown(payload);
  const repoRelativePath = `src/content/notes/${slug}.md`;
  const mode = getPersistenceMode();

  if (mode === 'github') {
    const action = payload.id ? 'update' : 'add';
    const commitUrl = await commitFileToGithub(
      repoRelativePath,
      markdown,
      `docs(garden): ${action} note ${slug}`
    );
    return { slug, storage: 'github', commitUrl };
  }

  const notesDir = resolve(process.cwd(), 'src/content/notes');
  await mkdir(notesDir, { recursive: true });
  await writeFile(resolve(notesDir, `${slug}.md`), markdown, 'utf8');
  return { slug, storage: 'local-fs' };
}

export async function saveInboxToRepo(
  items: InboxItem[]
): Promise<{ storage: 'local-fs' | 'github' | 'memory-only'; commitUrl?: string }> {
  const jsonContent = `${JSON.stringify(items, null, 2)}\n`;
  const mode = getPersistenceMode();

  if (mode === 'github') {
    const commitUrl = await commitFileToGithub(
      'src/data/inbox.json',
      jsonContent,
      `chore(inbox): update sniffed frontier items (${items.length})`
    );
    return { storage: 'github', commitUrl };
  }

  try {
    const targetPath = resolve(process.cwd(), 'src/data/inbox.json');
    await writeFile(targetPath, jsonContent, 'utf8');
    return { storage: 'local-fs' };
  } catch {
    return { storage: 'memory-only' };
  }
}

async function deleteFileFromGithub(
  repoRelativePath: string,
  commitMessage: string
): Promise<string | undefined> {
  const token = readEnv('GITHUB_TOKEN');
  const owner = readEnv('GITHUB_OWNER');
  const repo = readEnv('GITHUB_REPO');
  const branch = readEnv('GITHUB_BRANCH') || 'main';

  if (!token || !owner || !repo) {
    throw new Error(
      '线上环境未配置 GITHUB_TOKEN / GITHUB_OWNER / GITHUB_REPO，无法自动从仓库删除文件。'
    );
  }

  const encodedPath = repoRelativePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'ai-frontier-hub',
  };

  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (getRes.status === 404) {
    return undefined;
  }
  if (!getRes.ok) {
    const txt = await getRes.text().catch(() => '');
    throw new Error(`读取 GitHub 文件状态失败（HTTP ${getRes.status}）：${txt.slice(0, 160)}`);
  }

  const existing = (await getRes.json()) as { sha?: string };
  if (!existing.sha) {
    throw new Error('未能获取目标文件的 GitHub SHA，无法执行删除。');
  }

  const delRes = await fetch(apiUrl, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({
      message: commitMessage,
      sha: existing.sha,
      branch,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!delRes.ok) {
    const txt = await delRes.text().catch(() => '');
    throw new Error(`删除 GitHub 仓库文件失败（HTTP ${delRes.status}）：${txt.slice(0, 180)}`);
  }

  const delData = (await delRes.json()) as { commit?: { html_url?: string } };
  return delData.commit?.html_url;
}

export async function deleteNoteFromRepo(rawId: string): Promise<SaveResult> {
  const slug = sanitizeSlug(rawId);
  const repoRelativePath = `src/content/notes/${slug}.md`;
  const mode = getPersistenceMode();

  if (mode === 'github') {
    const commitUrl = await deleteFileFromGithub(
      repoRelativePath,
      `docs(garden): delete note ${slug}`
    );
    return { slug, storage: 'github', commitUrl };
  }

  const filePath = resolve(process.cwd(), 'src/content/notes', `${slug}.md`);
  try {
    await unlink(filePath);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'ENOENT') {
      throw err;
    }
  }
  return { slug, storage: 'local-fs' };
}

export async function saveAuthorToRepo(
  author: AuthorProfile
): Promise<{ storage: 'local-fs' | 'github'; commitUrl?: string }> {
  const jsonContent = `${JSON.stringify(author, null, 2)}\n`;
  const mode = getPersistenceMode();

  if (mode === 'github') {
    const commitUrl = await commitFileToGithub(
      'src/data/author.json',
      jsonContent,
      'docs(blog): update author profile'
    );
    return { storage: 'github', commitUrl };
  }

  const targetPath = resolve(process.cwd(), 'src/data/author.json');
  await writeFile(targetPath, jsonContent, 'utf8');
  return { storage: 'local-fs' };
}
