import { pluginVersion } from '../version.ts';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types';
import type { WorkspacePanelState } from '@repo-atlas/ui';
import { Modal, RepoAtlasApp, parseResult } from '@repo-atlas/ui';
import type { CallParams } from '@repo-atlas/ui';
import { z } from 'zod';
import '@repo-atlas/ui/styles.css';
import '@repo-atlas/ui/wiki.css';
import '@repo-atlas/ui/modal.css';

type ApplyContextParams = { readonly context: ReturnType<App['getHostContext']> };

/** 跟随宿主主题与安全区域，不改变工作区数据。 */
function applyContext(params: ApplyContextParams): void {
  if (params.context?.theme) applyDocumentTheme(params.context.theme);
  if (params.context?.styles?.variables)
    applyHostStyleVariables(params.context.styles.variables);
  const insets = params.context?.safeAreaInsets;
  if (insets) {
    document.documentElement.style.setProperty('--safe-top', `${insets.top}px`);
    document.documentElement.style.setProperty('--safe-bottom', `${insets.bottom}px`);
    document.documentElement.style.setProperty('--safe-left', `${insets.left}px`);
    document.documentElement.style.setProperty('--safe-right', `${insets.right}px`);
  }
}

/** 浏览器启动边界：连接已安装 MCP App，消费入口结果并提供只读刷新。 */
async function mount(): Promise<void> {
  const container = document.getElementById('root');
  if (!container) throw new Error('Missing application root.');
  const root = createRoot(container);
  const app = new App(
    { name: 'RepoAtlas', version: pluginVersion },
    {},
    { autoResize: false },
  );
  let connected = false;
  let reading = false;
  let state: WorkspacePanelState = { status: 'loading' };

  /** 解析 Codex 工具错误并提取结构化响应。 */
  async function call(params: CallParams): Promise<unknown> {
    const result = await app.callServerTool({
      name: params.name,
      arguments: params.args,
    });
    if (result.isError) {
      const failure = z.object({ error: z.string() }).safeParse(result.structuredContent);
      throw new Error(failure.success ? failure.data.error : '插件操作失败。');
    }
    return result.structuredContent;
  }

  /** 将桥接状态传入纯展示组件。 */
  function render(): void {
    root.render(
      createElement(RepoAtlasApp, {
        call,
        renderManagement: (params) => createElement(Modal, params),
        host: 'Codex',
        state,
        connected,
        onRefresh: refresh,
      }),
    );
  }

  /** 接收初始结果或刷新结果；校验失败时清空旧列表并显示错误。 */
  function receive(params: CallToolResult): void {
    const result = parseResult({ value: params.structuredContent });
    state = result
      ? { status: 'ready', result }
      : { status: 'failed', message: '无法识别工作区数据，请重试。' };
    render();
  }

  /** 用户触发重新读取；不缓存旧结果，不推断当前聊天根目录。 */
  async function refresh(): Promise<void> {
    if (!connected || reading) return;
    reading = true;
    state = { status: 'loading' };
    render();
    try {
      receive(await app.callServerTool({ name: 'list_workspaces', arguments: {} }));
    } catch {
      state = { status: 'failed', message: '读取失败，请检查插件连接后重试。' };
      render();
    } finally {
      reading = false;
    }
  }

  // 在连接前注册，使用宿主自动调用入口工具的首个结果，避免重复读取。
  app.ontoolresult = receive;
  app.ontoolcancelled = () => {
    state = { status: 'failed', message: '读取已取消，请刷新重试。' };
    render();
  };
  app.onhostcontextchanged = (context) => applyContext({ context });
  render();
  try {
    await app.connect();
    connected = true;
    applyContext({ context: app.getHostContext() });
    render();
  } catch {
    state = {
      status: 'failed',
      message: '无法连接 Codex，请关闭此页面后重新打开 RepoAtlas。',
    };
    render();
  }
}

void mount();
