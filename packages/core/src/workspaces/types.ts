/** 一个宿主项目可以关联多个根目录；这些目录属于同一个工作区。 */
export type Workspace = {
  readonly id: string;
  readonly name: string;
  readonly paths: readonly string[];
  readonly platform: string;
  readonly isCurrent: boolean | null;
};

export type WorkspaceProject = {
  readonly id: string;
  readonly name: string;
  readonly paths: readonly string[];
};

export type WorkspaceReadResult =
  | {
      readonly status: 'success' | 'empty';
      readonly scope: 'registered-local';
      readonly source: string;
      readonly workspaces: readonly Workspace[];
    }
  | {
      readonly status: 'unsupported' | 'error';
      readonly scope: 'unknown';
      readonly source: string;
      readonly workspaces: readonly [];
      readonly code:
        'source-not-found' | 'schema-unsupported' | 'invalid-data' | 'read-failed';
      readonly message: string;
    };
