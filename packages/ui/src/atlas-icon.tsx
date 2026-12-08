type AtlasIconProps = {
  readonly name:
    'back' | 'book' | 'menu' | 'file' | 'settings' | 'cards' | 'eye' | 'code';
  readonly size?: number;
};
const paths = {
  back: 'M19 12H5m7-7-7 7 7 7',
  book: 'M12 5v16m0-16C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 1Z',
  menu: 'M9 5h12M9 12h12M9 19h12M3 5h.01M3 12h.01M3 19h.01',
  file: 'M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 12h8M8 16h8',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  cards: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
};

/** 与宿主颜色一致的线性图标，按钮可访问名称由调用方提供。 */
export function AtlasIcon(props: AtlasIconProps) {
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
