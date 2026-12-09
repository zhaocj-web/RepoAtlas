import type { ReactNode } from 'react';
import type { WikiProject, WikiSettings, WikiModel } from '@repo-atlas/wiki';
export type WikiAction =
  | 'save'
  | 'generate'
  | 'update'
  | 'resume'
  | 'pause'
  | 'cancel'
  | 'export'
  | 'refreshModels'
  | 'cleanupPreview'
  | 'cleanup';
/** 公共管理内容交给对应插件承载，不依赖具体弹窗实现。 */
export type RenderManagementParams = {
  readonly id: string;
  readonly open: boolean;
  readonly title: string;
  readonly children: ReactNode;
  readonly footer: ReactNode;
  readonly onClose: () => void;
};

export type WikiPanelProps = {
  readonly host?: string | undefined;
  readonly referenceHint?: string | undefined;
  readonly renderManagement: (params: RenderManagementParams) => ReactNode;
  readonly onBack: () => void;
  readonly project: WikiProject;
  readonly settings: WikiSettings;
  readonly models: readonly WikiModel[];
  readonly busy: boolean;
  readonly dirty: boolean;
  readonly message: string | null;
  readonly error: string | null;
  readonly cleanup: { readonly count: number; readonly bytes: number } | null;
  readonly onAction: (params: { readonly action: WikiAction }) => void;
  readonly onChange: (params: {
    readonly settings: WikiSettings;
    readonly immediate?: boolean;
  }) => void;
  readonly onSource: (params: {
    readonly jobId?: string;
    readonly path: string;
    readonly startLine: number;
    readonly endLine: number;
  }) => void;
};
