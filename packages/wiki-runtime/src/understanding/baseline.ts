import { execFile } from 'node:child_process';
import { lstat, realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import type { AnalysisRun } from '@repo-atlas/wiki';
import { defaultExclusions } from './source-tools.ts';
const execute = promisify(execFile);
type BaselineParams = {
  readonly root: string;
  readonly exclude: readonly string[];
  readonly signal: AbortSignal;
};
/** Git 元数据也必须位于所选目录；外部 worktree 元数据明确标为不可读取。 */
export async function readAnalysisBaseline(
  params: BaselineParams,
): Promise<AnalysisRun['baseline']> {
  const exclusions = [...defaultExclusions, ...params.exclude];
  try {
    const directory = join(params.root, '.git');
    if (
      !(await lstat(directory)).isDirectory() ||
      (await realpath(directory)) !== directory
    )
      throw new Error('Git 元数据不在所选根目录内，未读取外部元数据。');
    const env = {
      PATH: process.env.PATH,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_OPTIONAL_LOCKS: '0',
      GIT_TERMINAL_PROMPT: '0',
    };
    /** 不启动 fsmonitor 或子模块进程，不刷新索引、不读取系统或用户配置。 */
    async function git(input: { readonly args: readonly string[] }): Promise<string> {
      params.signal.throwIfAborted();
      const result = await execute(
        'git',
        [
          '--no-optional-locks',
          '-c',
          'core.fsmonitor=false',
          '-c',
          'core.untrackedCache=false',
          '-C',
          params.root,
          ...input.args,
        ],
        { env, signal: params.signal, timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
      );
      return result.stdout.trim();
    }
    const common = await git({ args: ['rev-parse', '--git-common-dir'] });
    if (relative(params.root, await realpath(join(params.root, common))).startsWith('..'))
      throw new Error('Git 公共元数据在根目录外。');
    const branch = await git({ args: ['branch', '--show-current'] });
    const commit = await git({ args: ['rev-parse', 'HEAD'] });
    const changes = await git({
      args: [
        'status',
        '--porcelain',
        '--untracked-files=normal',
        '--ignore-submodules=all',
      ],
    });
    return {
      branch: branch || null,
      commit,
      dirty: Boolean(changes),
      gitError: null,
      exclusions,
    };
  } catch (error) {
    params.signal.throwIfAborted();
    return {
      branch: null,
      commit: null,
      dirty: null,
      gitError: error instanceof Error ? error.message : '无法读取 Git 基线。',
      exclusions,
    };
  }
}
