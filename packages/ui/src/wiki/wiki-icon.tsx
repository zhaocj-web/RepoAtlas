type WikiIconProps = {
  readonly name: 'back' | 'book' | 'menu' | 'file' | 'settings';
  readonly size?: number;
};
const paths = {
  back: 'M19 12H5m7-7-7 7 7 7',
  book: 'M12 5v16m0-16C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 1Z',
  menu: 'M9 5h12M9 12h12M9 19h12M3 5h.01M3 12h.01M3 19h.01',
  file: 'M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 12h8M8 16h8',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
};

/** 与宿主颜色一致的线性图标，按钮可访问名称由调用方提供。 */
export function WikiIcon(props: WikiIconProps) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[props.name]} />
    </svg>
  );
}
