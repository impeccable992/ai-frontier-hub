import type { SearchDocument } from './types';

export interface SearchResult {
  doc: SearchDocument;
  snippet: string;
  score: number;
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function extractSnippet(text: string, terms: string[], maxLength = 128): string {
  const clean = normalizeWhitespace(text);
  if (!clean) {
    return '';
  }

  const lower = clean.toLowerCase();
  let matchIndex = -1;
  let matchLength = 0;

  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      matchIndex = idx;
      matchLength = term.length;
      break;
    }
  }

  if (matchIndex === -1) {
    return clean.length <= maxLength ? clean : `${clean.slice(0, maxLength - 1)}…`;
  }

  if (clean.length <= maxLength) {
    return clean;
  }

  const beforeContext = 36;
  const start = Math.max(0, matchIndex - beforeContext);
  const end = Math.min(clean.length, start + Math.max(maxLength, matchLength + beforeContext));
  const adjustedStart = Math.max(0, end - maxLength);

  const prefix = adjustedStart > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(adjustedStart, end)}${suffix}`;
}

export function searchDocuments(
  docs: SearchDocument[],
  query: string,
  limit = 12
): SearchResult[] {
  const trimmed = query.trim();
  if (!trimmed || limit <= 0) {
    return [];
  }

  const fullQuery = trimmed.toLowerCase();
  const tokens = fullQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [];
  }

  const searchTerms = tokens.length > 1 ? [fullQuery, ...tokens] : tokens;
  const results: SearchResult[] = [];

  for (const doc of docs) {
    const titleLower = doc.title.toLowerCase();
    const summaryLower = doc.summary.toLowerCase();
    const metaLower = (doc.meta ?? '').toLowerCase();
    const bodyLower = (doc.body ?? '').toLowerCase();
    const tagsLower = doc.tags.map((tag) => tag.toLowerCase());
    const tagsJoined = tagsLower.join(' ');

    const combined = `${titleLower} ${tagsJoined} ${metaLower} ${summaryLower} ${bodyLower}`;
    if (!tokens.every((token) => combined.includes(token))) {
      continue;
    }

    let score = 0;

    if (titleLower === fullQuery) {
      score += 120;
    } else if (titleLower.includes(fullQuery)) {
      score += 60;
    }

    if (tokens.length > 1) {
      if (tagsLower.some((tag) => tag === fullQuery)) {
        score += 45;
      } else if (tagsJoined.includes(fullQuery)) {
        score += 24;
      }
      if (summaryLower.includes(fullQuery)) {
        score += 18;
      }
      if (bodyLower.includes(fullQuery)) {
        score += 10;
      }
    }

    for (const token of tokens) {
      if (titleLower.includes(token)) {
        score += 36;
        if (titleLower.startsWith(token)) {
          score += 12;
        }
      }
      if (tagsLower.some((tag) => tag === token)) {
        score += 32;
      } else if (tagsJoined.includes(token)) {
        score += 22;
      }
      if (metaLower.includes(token)) {
        score += 14;
      }
      if (summaryLower.includes(token)) {
        score += 12;
      }
      if (bodyLower.includes(token)) {
        score += 5;
      }
    }

    const summaryMatched = searchTerms.some((term) => summaryLower.includes(term));
    const bodyMatched = searchTerms.some((term) => bodyLower.includes(term));

    let snippet: string;
    if (summaryMatched) {
      snippet = extractSnippet(doc.summary, searchTerms);
    } else if (bodyMatched && doc.body) {
      snippet = extractSnippet(doc.body, searchTerms);
    } else {
      snippet = extractSnippet(doc.summary || doc.body || '', searchTerms);
    }

    results.push({ doc, snippet, score });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.doc.title.localeCompare(b.doc.title, 'zh-CN');
  });

  return results.slice(0, limit);
}
