import { useRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AdminButton,
  AdminDropdownMenu,
  AdminDropdownMenuTrigger,
  AdminDropdownMenuContent,
  AdminDropdownMenuItem,
} from './AdminGlass';
export function WritingMenu({
  icon: Icon,
  label,
  items,
  disabled = false,
  focusAction = false,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  focusAction?: boolean;
  items: { label: string; icon: LucideIcon; run: () => void; disabled?: boolean }[];
}) {
  const invokedRef = useRef(false);
  return (
    <AdminDropdownMenu
      onOpenChange={(open) => {
        if (!open) invokedRef.current = false;
      }}
    >
      <AdminDropdownMenuTrigger asChild>
        <AdminButton size="sm" iconOnly variant="secondary" disabled={disabled} aria-label={label} title={label}>
          <Icon size={16} aria-hidden />
        </AdminButton>
      </AdminDropdownMenuTrigger>
      <AdminDropdownMenuContent
        align="end"
        finalFocus={() => (focusAction && invokedRef.current ? (document.activeElement as HTMLElement | null) : undefined)}
      >
        {items.map(({ label: itemLabel, icon: Item, run, disabled: itemDisabled }) => (
          <AdminDropdownMenuItem
            key={itemLabel}
            disabled={itemDisabled}
            onSelect={() => {
              invokedRef.current = true;
              run();
            }}
          >
            <Item size={15} aria-hidden />
            {itemLabel}
          </AdminDropdownMenuItem>
        ))}
      </AdminDropdownMenuContent>
    </AdminDropdownMenu>
  );
}
