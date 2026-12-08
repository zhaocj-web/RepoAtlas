import type { ModelSelection, WikiModel } from '@repo-atlas/wiki';

type ModelPickerProps = {
  readonly label: string;
  readonly value: ModelSelection | null;
  readonly models: readonly WikiModel[];
  readonly inheritLabel: string;
  readonly disabled: boolean;
  readonly onChange: (params: { readonly selection: ModelSelection | null }) => void;
};

/** 模型和思考强度只显示宿主返回的能力，不保留不兼容的强度值。 */
export function ModelPicker(props: ModelPickerProps) {
  const model = props.models.find((model) => model.model === props.value?.model);
  return (
    <div className="model-picker">
      <label>
        {props.label}
        <select
          value={props.value?.model ?? ''}
          disabled={props.disabled}
          onChange={(event) => {
            const next = props.models.find((model) => model.model === event.target.value);
            props.onChange({
              selection: next
                ? {
                    model: next.model,
                    reasoningEffort: next.supportedReasoningEfforts.some(
                      (effort) => effort.reasoningEffort === props.value?.reasoningEffort,
                    )
                      ? (props.value?.reasoningEffort ?? null)
                      : null,
                  }
                : null,
            });
          }}
        >
          <option value="">{props.inheritLabel}</option>
          {props.value && !model && (
            <option value={props.value.model}>{props.value.model}（当前不可用）</option>
          )}
          {props.models.map((model) => (
            <option key={model.model} value={model.model}>
              {model.displayName}
            </option>
          ))}
        </select>
      </label>
      {model && (
        <label>
          思考强度
          <select
            disabled={props.disabled}
            value={props.value?.reasoningEffort ?? ''}
            onChange={(event) =>
              props.onChange({
                selection: {
                  model: model.model,
                  reasoningEffort: event.target.value || null,
                },
              })
            }
          >
            <option value="">模型默认（{model.defaultReasoningEffort}）</option>
            {model.supportedReasoningEfforts.map((effort) => (
              <option key={effort.reasoningEffort} value={effort.reasoningEffort}>
                {effort.reasoningEffort}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
