import type { ReactNode } from 'react';
import type { WikiModel, WikiProject, WikiPreferences } from '@repo-atlas/wiki';
import type { AnalysisEvidence } from '@repo-atlas/wiki';
import type { CallParams } from '../repo-atlas-app.tsx';
export type WikiAction = 'save' | 'export' | 'cleanupPreview' | 'cleanup';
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
  readonly onEvidence: (params: { readonly evidence: AnalysisEvidence }) => void;
  readonly call: (params: CallParams) => Promise<unknown>;
  readonly renderManagement: (params: RenderManagementParams) => ReactNode;
  readonly onBack: () => void;
  readonly project: WikiProject;
  readonly settings: WikiPreferences;
  readonly loadModels: () => Promise<readonly WikiModel[]>;
  readonly busy: boolean;
  readonly dirty: boolean;
  readonly message: string | null;
  readonly error: string | null;
  readonly cleanup: { readonly count: number; readonly bytes: number } | null;
  readonly onAction: (params: { readonly action: WikiAction }) => void;
  readonly onChange: (params: { readonly settings: WikiPreferences }) => void;
  readonly onSource: (params: {
    readonly jobId?: string;
    readonly path: string;
    readonly startLine: number;
    readonly endLine: number;
  }) => void;
};
