#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSniffWithFetcher } from './sniff-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const sourcesPath = path.join(rootDir, 'src', 'data', 'sources.json');
const inboxPath = path.join(rootDir, 'src', 'data', 'inbox.json');

async function main() {
  console.log('正在读取信源配置与历史收件箱...');
  const [sourcesRaw, inboxRaw] = await Promise.all([
    readFile(sourcesPath, 'utf-8'),
    readFile(inboxPath, 'utf-8'),
  ]);

  const sources = JSON.parse(sourcesRaw);
  const existingInbox = JSON.parse(inboxRaw);

  const feedCount = sources.filter((s) => Boolean(s.feedUrl)).length;
  console.log(`共发现 ${sources.length} 个信源，其中 ${feedCount} 个配置了 RSS/Atom 订阅源，开始嗅探...`);

  const fetcher = (url) =>
    fetch(url, {
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': 'AI-Frontier-Hub-Sniffer/1.0 (+https://github.com)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });

  const result = await runSniffWithFetcher(sources, existingInbox, fetcher, { maxPerSource: 8 });

  await writeFile(inboxPath, `${JSON.stringify(result.items, null, 2)}\n`, 'utf-8');

  console.log(
    `嗅探完成：成功抓取 ${result.fetchedSourceCount}/${feedCount} 个订阅源，新增 ${result.addedCount} 条前沿信号，收件箱总计 ${result.items.length} 条。`
  );

  if (result.failedSources.length > 0) {
    console.log(
      `以下 ${result.failedSources.length} 个信源本次未能抓取（已保留历史数据）：${result.failedSources
        .map((s) => `${s.name} (${s.reason})`)
        .join('、')}`
    );
  }
}

main().catch((error) => {
  console.error('前沿情报嗅探发生未预期错误：', error);
  process.exitCode = 1;
});
