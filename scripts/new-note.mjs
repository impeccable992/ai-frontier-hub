#!/usr/bin/env node
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const notesDir = path.join(rootDir, 'src', 'content', 'notes');

const VALID_TYPES = ['intel', 'note', 'blog'];
const VALID_MATURITY = ['seedling', 'budding', 'evergreen'];
const VALID_TRACKS = ['frontier', 'domain', 'architecture', 'coding'];

function sanitizeSlug(raw) {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `note-${Date.now().toString(36)}`;
}

function parseList(raw) {
  return raw
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function escapeYamlString(value) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function promptEnum(rl, label, validValues, defaultValue) {
  const answer = (await rl.question(`${label}（可选：${validValues.join(' / ')}，默认 ${defaultValue}）：`)).trim();
  if (!answer) {
    return defaultValue;
  }
  if (validValues.includes(answer)) {
    return answer;
  }
  console.log(`输入「${answer}」不在合法选项中，已自动回退为默认值「${defaultValue}」。`);
  return defaultValue;
}

async function main() {
  const rl = createInterface({ input, output });
  try {
    console.log('\n=== AI 前沿研究台 · 新建知识花园笔记 ===\n');

    const title = (await rl.question('1. 笔记标题（必填）：')).trim();
    if (!title) {
      console.error('已取消：笔记标题不能为空。');
      process.exitCode = 1;
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const rawSlug = await rl.question('2. 英文文件短名 slug（如 anthropic-context-notes，留空自动生成）：');
    const slug = sanitizeSlug(rawSlug);

    const type = await promptEnum(rl, '3. 内容类型', VALID_TYPES, 'intel');
    const maturity = await promptEnum(rl, '4. 成熟度', VALID_MATURITY, 'seedling');
    const track = await promptEnum(rl, '5. 主线方向', VALID_TRACKS, 'frontier');

    const labsRaw = await rl.question('6. 关联实验室（逗号分隔，如 Anthropic, OpenAI，可留空）：');
    const tagsRaw = await rl.question('7. 标签（逗号分隔，如 Agent, ContextEngineering，可留空）：');
    const summaryRaw = (await rl.question('8. 一句话摘要（留空则默认使用标题）：')).trim();
    const sourceUrlRaw = (await rl.question('9. 一手信源链接（可选，如 https://...，可留空）：')).trim();

    const labs = parseList(labsRaw);
    const tags = parseList(tagsRaw);
    const summary = summaryRaw || title;

    let sourceUrlLine = '';
    if (sourceUrlRaw) {
      try {
        new URL(sourceUrlRaw);
        sourceUrlLine = `sourceUrl: "${escapeYamlString(sourceUrlRaw)}"\n`;
      } catch {
        console.log('提示：输入的信源链接格式无效，已自动忽略 sourceUrl 字段。');
      }
    }

    await mkdir(notesDir, { recursive: true });
    const filename = `${today}-${slug}.md`;
    const targetPath = path.join(notesDir, filename);

    let exists = false;
    try {
      await access(targetPath);
      exists = true;
    } catch {
      exists = false;
    }

    if (exists) {
      console.error(`创建失败：文件已存在 -> src/content/notes/${filename}`);
      process.exitCode = 1;
      return;
    }

    const frontmatter = [
      '---',
      `title: "${escapeYamlString(title)}"`,
      `date: "${today}"`,
      `type: "${type}"`,
      `maturity: "${maturity}"`,
      `track: "${track}"`,
      `labs: [${labs.map((l) => `"${escapeYamlString(l)}"`).join(', ')}]`,
      `tags: [${tags.map((t) => `"${escapeYamlString(t)}"`).join(', ')}]`,
      `summary: "${escapeYamlString(summary)}"`,
      sourceUrlLine ? sourceUrlLine.trimEnd() : null,
      'published: false',
      'relatedSkills: []',
      '---',
    ]
      .filter((line) => line !== null)
      .join('\n');

    const body = `${frontmatter}

## 一、核心信号与问题背景

- 待补充：这篇情报 / 拆解解决什么核心问题？有哪些反直觉的事实或边界条件？

## 二、底层机制与工程拆解

- 待补充：结合代码、架构图或论文公式拆解其关键取舍。

## 三、个人判断与下一步验证

- [ ] 待补充：准备如何通过最小实验或代码复现来验证上述结论？
`;

    await writeFile(targetPath, body, 'utf-8');
    console.log(`\n创建成功：src/content/notes/${filename}`);
    console.log('提示：完善正文后运行 npm run build 校验，推送至 GitHub 即可通过 Cloudflare Pages 自动发布。\n');
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error('新建笔记失败：', error);
  process.exitCode = 1;
});
