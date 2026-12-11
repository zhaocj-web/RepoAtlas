import { mkdir, lstat, readFile, writeFile, rename, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { WikiManifest } from '@repo-atlas/wiki';
import { digest } from './source-file.ts';

type ExportParams = {
  readonly root: string;
  readonly manifest: WikiManifest;
  readonly directory: string;
};

/** 仅在显式启用导出后写入项目；人工修改与符号链接冲突会终止导出。 */
export async function exportWiki(params: ExportParams): Promise<void> {
  let target = params.root;
  for (const part of ['.repo-atlas', 'wiki', params.manifest.settings.language]) {
    target = join(target, part);
    await mkdir(target, { recursive: true });
    if ((await realpath(target)) !== target || !(await lstat(target)).isDirectory())
      throw new Error('Wiki 导出目录必须是项目内的真实目录。');
  }
  const indexPath = join(
    params.directory,
    `export-${digest({ text: params.root + params.manifest.settings.language })}.json`,
  );
  let previous: Record<string, string> = {};
  try {
    previous = z
      .record(z.string(), z.string())
      .parse(JSON.parse(await readFile(indexPath, 'utf8')));
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
      throw error;
  }
  const files = params.manifest.pages.map((page) => ({
    name: `${page.plan.id}.md`,
    content: `${page.content}\n\n${page.verified ? '' : '> 此页面仍有未核验事项，请对照源码。\n'}`,
  }));
  files.push({
    name: 'index.md',
    content: `# ${params.manifest.outline.title}\n\n${params.manifest.outline.description}\n\n${params.manifest.pages.map((page) => `- [${page.plan.title}](./${page.plan.id}.md)`).join('\n')}\n`,
  });
  const hashes: Record<string, string> = { ...previous };
  for (const file of files) {
    const path = join(target, file.name);
    try {
      if ((await lstat(path)).isSymbolicLink())
        throw new Error('导出文件不能是符号链接。');
      const current = digest({ text: await readFile(path, 'utf8') });
      if (current !== previous[file.name] && current !== digest({ text: file.content }))
        throw new Error(`导出冲突：${file.name} 已存在或被手工修改。`);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
        throw error;
    }
  }
  for (const file of files) {
    const temporary = join(target, `.${randomUUID()}.tmp`);
    await writeFile(temporary, file.content, { flag: 'wx', mode: 0o600 });
    await rename(temporary, join(target, file.name));
    hashes[file.name] = digest({ text: file.content });
    // 每个文件写完即记录，断电后不会把上次导出的文件误判为人工文件。
    const temporaryIndex = `${indexPath}.${randomUUID()}.tmp`;
    await writeFile(temporaryIndex, JSON.stringify(hashes), { mode: 0o600 });
    await rename(temporaryIndex, indexPath);
  }
}
