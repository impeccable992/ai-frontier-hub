import { useEffect, useMemo, useState } from 'react';
import {
  countArticleWords,
  loadAuthorOverride,
  loadDeletedNoteIds,
  loadNoteOverrides,
  mergeNotesWithOverrides,
  NOTE_OVERRIDES_EVENT,
  saveAuthorOverride,
  saveNoteOverride,
  type EditableNoteItem,
} from '../lib/note-overrides';
import type { AuthorProfile } from '../lib/types';
import { NoteEditorModal } from './NoteEditorModal';
import { showToast } from './Toast';

export interface PersonalBlogViewProps {
  author: AuthorProfile;
  notes: EditableNoteItem[];
}

export function PersonalBlogView({ author: initialAuthor, notes }: PersonalBlogViewProps) {
  const [author, setAuthor] = useState<AuthorProfile>(initialAuthor);
  const [noteOverrides, setNoteOverrides] = useState<Record<string, EditableNoteItem>>({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  // Author bio editor state
  const [editingBio, setEditingBio] = useState(false);
  const [nameInput, setNameInput] = useState(initialAuthor.name);
  const [roleInput, setRoleInput] = useState(initialAuthor.role);
  const [bioInput, setBioInput] = useState(initialAuthor.bio);
  const [locationInput, setLocationInput] = useState(initialAuthor.location ?? '');
  const [focusInput, setFocusInput] = useState(initialAuthor.focusAreas.join(', '));
  const [githubInput, setGithubInput] = useState(initialAuthor.links.github ?? '');
  const [zhihuInput, setZhihuInput] = useState(initialAuthor.links.zhihu ?? '');
  const [emailInput, setEmailInput] = useState(initialAuthor.links.email ?? '');
  const [savingBio, setSavingBio] = useState(false);

  // Article editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<EditableNoteItem | null>(null);
  const [unpublishingId, setUnpublishingId] = useState<string | null>(null);

  const staticNoteIds = useMemo(() => new Set(notes.map((n) => n.id)), [notes]);

  useEffect(() => {
    const syncAll = () => {
      setNoteOverrides(loadNoteOverrides());
      setDeletedIds(loadDeletedNoteIds());
      const authorOverride = loadAuthorOverride();
      if (authorOverride) {
        setAuthor(authorOverride);
      }
    };
    syncAll();
    window.addEventListener(NOTE_OVERRIDES_EVENT, syncAll);
    window.addEventListener('storage', syncAll);
    return () => {
      window.removeEventListener(NOTE_OVERRIDES_EVENT, syncAll);
      window.removeEventListener('storage', syncAll);
    };
  }, []);

  const publishedPosts = useMemo(() => {
    return mergeNotesWithOverrides(notes, noteOverrides, deletedIds).filter((n) => n.published);
  }, [notes, noteOverrides, deletedIds]);

  const openBioEditor = () => {
    setNameInput(author.name);
    setRoleInput(author.role);
    setBioInput(author.bio);
    setLocationInput(author.location ?? '');
    setFocusInput(author.focusAreas.join(', '));
    setGithubInput(author.links.github ?? '');
    setZhihuInput(author.links.zhihu ?? '');
    setEmailInput(author.links.email ?? '');
    setEditingBio(true);
  };

  const handleSaveBio = async () => {
    if (!nameInput.trim()) {
      showToast('昵称不能为空', 'error');
      return;
    }
    setSavingBio(true);
    const nextAuthor: AuthorProfile = {
      name: nameInput.trim(),
      role: roleInput.trim() || 'AI 研究与工程学习者',
      bio: bioInput.trim(),
      location: locationInput.trim() || undefined,
      focusAreas: focusInput
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
      links: {
        github: githubInput.trim() || undefined,
        zhihu: zhihuInput.trim() || undefined,
        email: emailInput.trim() || undefined,
        website: author.links.website,
      },
    };

    try {
      const res = await fetch('/api/author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextAuthor),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        storage?: 'local-fs' | 'github';
        author?: AuthorProfile;
      };
      if (!res.ok || !data.author) {
        showToast(data.error ?? '保存个人简介失败，请先在情报花园输入管理员口令解锁', 'error');
        return;
      }
      saveAuthorOverride(data.author);
      setAuthor(data.author);
      setEditingBio(false);
      showToast(
        data.storage === 'github'
          ? '个人简介已保存并自动 Commit 到 GitHub'
          : '个人简介已保存至本地 src/data/author.json',
        'success'
      );
    } catch {
      showToast('保存个人简介失败，请检查网络连接', 'error');
    } finally {
      setSavingBio(false);
    }
  };

  const handleUnpublish = async (post: EditableNoteItem) => {
    setUnpublishingId(post.id);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...post,
          published: false,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        note?: EditableNoteItem;
      };
      if (!res.ok || !data.note) {
        showToast(data.error ?? '撤回失败，请先输入管理员口令解锁', 'error');
        return;
      }
      saveNoteOverride(data.note);
      setNoteOverrides(loadNoteOverrides());
      showToast('已从个人博客撤回（文章仍完整保留在情报花园）', 'success');
    } catch {
      showToast('操作失败，请检查服务端连接', 'error');
    } finally {
      setUnpublishingId(null);
    }
  };

  const monogram = author.name.slice(0, 2).toUpperCase();

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* Minimalist Researcher Author Bio Card */}
      <section className="surface-card p-6 sm:p-8">
        {!editingBio ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--accent)] text-sm font-semibold tracking-wider text-[var(--accent-foreground)]"
                >
                  {monogram}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
                      {author.name}
                    </h1>
                    {author.location && (
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                        {author.location}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-medium text-[var(--text-secondary)] sm:text-sm">
                    {author.role}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openBioEditor}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                >
                  编辑个人简介
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingNote(null);
                    setEditorOpen(true);
                  }}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                >
                  + 写新博客
                </button>
              </div>
            </div>

            <p className="text-sm leading-7 text-[var(--text-secondary)]">{author.bio}</p>

            {author.focusAreas.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[var(--text-muted)]">关注方向：</span>
                {author.focusAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text)]"
                  >
                    {area}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                {author.links.github && (
                  <a
                    href={author.links.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[var(--text-secondary)] hover:text-[var(--text)] hover:underline"
                  >
                    GitHub ↗
                  </a>
                )}
                {author.links.zhihu && (
                  <a
                    href={author.links.zhihu}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[var(--text-secondary)] hover:text-[var(--text)] hover:underline"
                  >
                    知乎 ↗
                  </a>
                )}
                {author.links.email && (
                  <a
                    href={`mailto:${author.links.email}`}
                    className="font-medium text-[var(--text-secondary)] hover:text-[var(--text)] hover:underline"
                  >
                    {author.links.email}
                  </a>
                )}
              </div>

              <span className="tabular-nums text-[var(--text-muted)]">
                已精选发布 {publishedPosts.length} 篇长文
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">编辑个人简介</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingBio}
                  onClick={() => setEditingBio(false)}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={savingBio}
                  onClick={() => void handleSaveBio()}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-60"
                >
                  {savingBio ? '保存中…' : '保存简介'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  昵称 / 姓名 *
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  所在地
                </label>
                <input
                  type="text"
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                  placeholder="例如：北京 / 上海"
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  一句话身份定位
                </label>
                <input
                  type="text"
                  value={roleInput}
                  onChange={(e) => setRoleInput(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  个人简介
                </label>
                <textarea
                  rows={3}
                  value={bioInput}
                  onChange={(e) => setBioInput(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs leading-relaxed text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  研究与关注方向（逗号分隔）
                </label>
                <input
                  type="text"
                  value={focusInput}
                  onChange={(e) => setFocusInput(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  GitHub 链接
                </label>
                <input
                  type="url"
                  value={githubInput}
                  onChange={(e) => setGithubInput(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  知乎主页链接（可选）
                </label>
                <input
                  type="url"
                  value={zhihuInput}
                  onChange={(e) => setZhihuInput(e.target.value)}
                  placeholder="https://www.zhihu.com/people/..."
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  联系邮箱（可选）
                </label>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Curated Blog Articles Timeline */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--text)]">
              精选博客文章
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              从情报花园中筛选打磨后公开发布的技术拆解与独立思考
            </p>
          </div>
          <a
            href="/garden"
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text)] hover:underline"
          >
            去情报花园挑选发布 →
          </a>
        </div>

        {publishedPosts.length === 0 ? (
          <div className="surface-card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <p className="text-sm font-medium text-[var(--text)]">还没有发布到个人博客的文章</p>
            <p className="max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              你可以在「情报花园」中点击任意满意卡片右上角的「发至博客」，或直接点击右上角「+ 写新博客」开始创作。
            </p>
            <div className="flex items-center gap-2 pt-1">
              <a
                href="/garden"
                className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
              >
                前往情报花园
              </a>
              <button
                type="button"
                onClick={() => {
                  setEditingNote(null);
                  setEditorOpen(true);
                }}
                className="btn-press rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
              >
                + 写第一篇博客
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {publishedPosts.map((post) => {
              const stats = countArticleWords(post.body ?? '');
              const isLocalNew = !staticNoteIds.has(post.id);

              return (
                <article
                  key={post.id}
                  className="surface-card hover-lift p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-[var(--text-muted)]">
                      <time dateTime={post.date} className="tabular-nums font-medium">
                        {post.date}
                      </time>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">约 {stats.minutes} 分钟阅读</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{stats.words} 字</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(post);
                          setEditorOpen(true);
                        }}
                        className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        disabled={unpublishingId === post.id}
                        onClick={() => void handleUnpublish(post)}
                        className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-50"
                      >
                        {unpublishingId === post.id ? '撤回中…' : '撤出博客'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5">
                    {isLocalNew ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(post);
                          setEditorOpen(true);
                        }}
                        className="text-left text-lg font-semibold leading-snug tracking-tight text-[var(--text)] hover:underline"
                      >
                        {post.title}
                      </button>
                    ) : (
                      <a
                        href={`/garden/${post.id}`}
                        className="block text-lg font-semibold leading-snug tracking-tight text-[var(--text)] hover:underline"
                      >
                        {post.title}
                      </a>
                    )}
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {post.summary}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {post.labs.map((lab) => (
                        <span
                          key={lab}
                          className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text)]"
                        >
                          {lab}
                        </span>
                      ))}
                      {post.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="text-[11px] text-[var(--text-muted)]">
                          #{tag}
                        </span>
                      ))}
                    </div>

                    {!isLocalNew ? (
                      <a
                        href={`/garden/${post.id}`}
                        className="text-xs font-medium text-[var(--text)] hover:underline"
                      >
                        阅读全文 →
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(post);
                          setEditorOpen(true);
                        }}
                        className="text-xs font-medium text-[var(--status-info)] hover:underline"
                      >
                        打开预览 / 编辑 →
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <NoteEditorModal
        open={editorOpen}
        initialNote={editingNote}
        defaultPublished={true}
        defaultType="blog"
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setNoteOverrides(loadNoteOverrides());
          setDeletedIds(loadDeletedNoteIds());
        }}
      />
    </div>
  );
}
