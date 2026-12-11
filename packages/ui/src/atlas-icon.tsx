import BackIcon from './assets/back.svg?react';
import BookIcon from './assets/book.svg?react';
import MenuIcon from './assets/menu.svg?react';
import SettingsIcon from './assets/settings.svg?react';
import CardsIcon from './assets/cards.svg?react';
import EyeIcon from './assets/eye.svg?react';
import CodeIcon from './assets/code.svg?react';

type AtlasIconProps = {
  readonly name: 'back' | 'book' | 'menu' | 'settings' | 'cards' | 'eye' | 'code';
  readonly size?: number;
};
const icons = {
  back: BackIcon,
  book: BookIcon,
  menu: MenuIcon,
  settings: SettingsIcon,
  cards: CardsIcon,
  eye: EyeIcon,
  code: CodeIcon,
};

/** 与宿主颜色一致的线性图标，按钮可访问名称由调用方提供。 */
export function AtlasIcon(props: AtlasIconProps) {
  const Icon = icons[props.name];
  return <Icon width={props.size ?? 16} height={props.size ?? 16} aria-hidden="true" />;
}
