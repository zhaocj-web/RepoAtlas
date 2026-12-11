import { useEffect, useState } from 'react';
import type { WikiModel, WikiPreferences } from '@repo-atlas/wiki';

type ModelPickerProps = {
  readonly label: string;
  readonly inheritLabel: string;
  readonly value: WikiPreferences['model'];
  readonly catalog: CatalogState;
  readonly onChange: (params: { readonly model: WikiPreferences['model'] }) => void;
};
type CatalogState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly models: readonly WikiModel[] }
  | { readonly status: 'error'; readonly message: string };
type DisplayNameParams = { readonly value: NonNullable<WikiPreferences['model']> };
type ModelCatalogParams = { readonly loadModels: () => Promise<readonly WikiModel[]> };

/** 已保存的旧 DSH 配置使用数组标识时，只将它转换成可读的名称。 */
function displayName(params: DisplayNameParams): string {
  if (params.value.displayName) return params.value.displayName;
  if (params.value.model.startsWith('[')) {
    try {
      const route: unknown = JSON.parse(params.value.model);
      if (
        Array.isArray(route) &&
        typeof route[0] === 'string' &&
        typeof route[1] === 'string'
      )
        return `${route[1]} · ${route[0]}`;
    } catch {
      return params.value.model;
    }
  }
  return params.value.model;
}

/** 一个设置面板共用一次目录请求，可在宿主配置变化或读取失败时刷新。 */
export function useModelCatalog(params: ModelCatalogParams) {
  const [catalog, setCatalog] = useState<CatalogState>({ status: 'loading' });
  const [request, setRequest] = useState(0);
  const loadModels = params.loadModels;
  useEffect(() => {
    let disposed = false;
    void loadModels().then(
      (models) => {
        if (!disposed) setCatalog({ status: 'ready', models });
      },
      (error: unknown) => {
        if (!disposed)
          setCatalog({
            status: 'error',
            message: error instanceof Error ? error.message : '无法读取模型列表。',
          });
      },
    );
    return () => {
      disposed = true;
    };
  }, [loadModels, request]);
  return {
    catalog,
    refresh: () => {
      setCatalog({ status: 'loading' });
      setRequest((value) => value + 1);
    },
  };
}

/** 列表项显示模型名称，提交时沿用宿主的稳定标识。 */
export function ModelPicker(props: ModelPickerProps) {
  const models = props.catalog.status === 'ready' ? props.catalog.models : [];
  const model = models.find((item) => item.model === props.value?.model);
  const efforts = model?.supportedReasoningEfforts ?? [];
  const effort = props.value?.reasoningEffort ?? '';
  return (
    <div className="wiki-model-picker">
      <select
        aria-label={props.label}
        value={props.value?.model ?? ''}
        disabled={props.catalog.status === 'loading'}
        onChange={(event) => {
          if (!event.target.value) {
            props.onChange({ model: null });
            return;
          }
          const selected = models.find((item) => item.model === event.target.value);
          if (selected) {
            const compatible = selected.supportedReasoningEfforts?.some(
              (entry) => entry.reasoningEffort === effort,
            );
            props.onChange({
              model: {
                model: selected.model,
                displayName: selected.displayName,
                reasoningEffort: compatible ? effort : null,
              },
            });
          }
        }}
      >
        <option value="">{props.inheritLabel}</option>
        {props.value && !model && (
          <option value={props.value.model}>
            {displayName({ value: props.value })}（已保存）
          </option>
        )}
        {models.map((item) => (
          <option key={item.model} value={item.model}>
            {item.displayName}
          </option>
        ))}
      </select>
      {props.value && (efforts.length > 0 || effort) && (
        <label>
          思考强度
          <select
            aria-label={`${props.label}思考强度`}
            value={effort}
            disabled={props.catalog.status === 'loading'}
            onChange={(event) => {
              if (props.value)
                props.onChange({
                  model: {
                    ...props.value,
                    reasoningEffort: event.target.value || null,
                  },
                });
            }}
          >
            <option value="">
              {model?.defaultReasoningEffort
                ? `模型默认（${model.defaultReasoningEffort}）`
                : '模型默认'}
            </option>
            {effort && !efforts.some((entry) => entry.reasoningEffort === effort) && (
              <option value={effort}>{effort}（已保存）</option>
            )}
            {efforts.map((entry) => (
              <option key={entry.reasoningEffort} value={entry.reasoningEffort}>
                {entry.reasoningEffort}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
