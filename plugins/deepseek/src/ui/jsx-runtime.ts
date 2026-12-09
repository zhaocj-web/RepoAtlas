import { createElement, Fragment } from 'react';
import type { ElementType, Key } from 'react';

export { Fragment };

/** 将自动 JSX 运行时接到 DSH 提供的 React 实例。 */
export function jsx(type: ElementType, props: Record<string, unknown> | null, key?: Key) {
  return createElement(type, { ...props, ...(key === undefined ? {} : { key }) });
}

export const jsxs = jsx;
