import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

export type SidebarItem = { to: string; label: string; icon: IconName };

// Height, corner and type of `sidebar-item` in DESIGN.md. The two components differ only in the colors.
const ITEM = 'flex h-touch-lg w-full flex-col items-center justify-center gap-xs rounded-md t-label';
const RESTING = 'bg-surface text-text-muted active:bg-highlight';
const CURRENT = 'bg-highlight text-primary';

type Props = { storeName: string; items: readonly SidebarItem[]; onSignOut: () => void };

/**
 * The menu: the name of the store, a link for each screen and "Sair" at the foot, a button because it is an action and not a place.
 * The address decides which item is the current one, also for a screen reader (`aria-current`): /estoque and what is below it, such as /estoque/12, mark the item that goes to /estoque.
 * On a low screen only the links scroll. A scroll bar would take the room of the words in this column, so it is hidden and the item cut in half shows that there is more.
 */
export function Sidebar({ storeName, items, onSignOut }: Props) {
  return (
    <nav aria-label="Principal" className="flex h-full w-sidebar shrink-0 flex-col border-r border-border bg-surface">
      <p className="mx-xs mt-md line-clamp-3 shrink-0 text-center t-label wrap-break-word text-text">{storeName}</p>
      <ul className="grid min-h-0 flex-1 content-start gap-sm overflow-y-auto p-sm [scrollbar-width:none]">
        {items.map(({ to, label, icon }) => (
          <li key={to}>
            <NavLink to={to} className={({ isActive }) => `${ITEM} ${isActive ? CURRENT : RESTING}`}>
              <Icon name={icon} />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="p-sm">
        <button type="button" onClick={onSignOut} className={`${ITEM} ${RESTING}`}>
          <Icon name="sair" />
          Sair
        </button>
      </div>
    </nav>
  );
}
