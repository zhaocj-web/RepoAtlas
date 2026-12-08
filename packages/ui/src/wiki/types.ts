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
export type WikiPanelProps = {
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
    readonly path: string;
    readonly startLine: number;
    readonly endLine: number;
  }) => void;
};
