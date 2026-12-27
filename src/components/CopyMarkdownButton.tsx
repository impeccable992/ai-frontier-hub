import { useEffect, useRef, useState } from 'react';
import { showToast } from './Toast';

export interface CopyMarkdownButtonProps {
  markdown: string;
  title: string;
}

export function CopyMarkdownButton({ markdown, title }: CopyMarkdownButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const cleanBody = markdown.trim();
    const payload = cleanBody ? `# ${title}\n\n${cleanBody}\n` : `# ${title}\n`;

    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      showToast('已复制纯净 Markdown，可直接粘贴至公众号/知乎', 'success');

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1800);
    } catch {
      showToast('复制失败，请检查浏览器剪贴板权限后重试', 'error');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
    >
      {copied ? (
        <svg
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </svg>
      )}
      <span>{copied ? '已复制纯净 Markdown' : '复制纯净 Markdown（发公众号/知乎）'}</span>
    </button>
  );
}

export default CopyMarkdownButton;
