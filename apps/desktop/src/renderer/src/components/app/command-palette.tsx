// The command palette (IA §5, components.md `command`): Go to every screen, and actions with
// their shortcuts. Jobs, applications and the other data groups join as their milestones land.
// English until M0.9 moves every string into i18next.
import { useNavigate } from '@tanstack/react-router';
import { createContext, use, useCallback, useEffect, useState } from 'react';

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { NAV_ITEMS } from '@/lib/nav';
import { isMacPlatform, shortcutAction, shortcutKeys } from '@/lib/shortcuts';
import { setThemeChoice, THEME_CHOICES } from '@/lib/theme';

import { THEME_OPTIONS } from './theme-switch';

const PaletteContext = createContext<() => void>(() => undefined);

/** Opens the palette; the page header's search field uses it. */
export const useOpenPalette = () => use(PaletteContext);

const keysLabel = (key: string) => shortcutKeys(key, isMacPlatform()).join(' ');

/** Holds the palette and the global shortcuts for everything inside the shell. */
export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  // Cleared on every open and close, so the palette always starts from the full list.
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const show = useCallback((next: boolean) => {
    setSearch('');
    setOpen(next);
  }, []);
  const openPalette = useCallback(() => {
    show(true);
  }, [show]);

  useEffect(() => {
    const isMac = isMacPlatform();
    const onKeyDown = (event: KeyboardEvent) => {
      const action = shortcutAction(event, isMac);
      if (!action) return;
      event.preventDefault();
      setSearch('');
      if (action.kind === 'palette') {
        setOpen((wasOpen) => !wasOpen);
      } else {
        setOpen(false);
        void navigate({ to: action.to });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [navigate]);

  const run = (action: () => void) => {
    show(false);
    action();
  };

  return (
    <PaletteContext value={openPalette}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={show}
        title="Command palette"
        description="Go to a screen or run an action"
      >
        <Command>
          <CommandInput
            placeholder="Search or run a command"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            <CommandGroup heading="Go to">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem
                    key={item.id}
                    value={`Go to ${item.label}`}
                    onSelect={() => {
                      run(() => void navigate({ to: item.to }));
                    }}
                  >
                    <Icon aria-hidden />
                    {item.label}
                    {item.shortcut && <CommandShortcut>{keysLabel(item.shortcut)}</CommandShortcut>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandGroup heading="Actions">
              {THEME_CHOICES.map((choice) => {
                const { label, Icon } = THEME_OPTIONS[choice];
                return (
                  <CommandItem
                    key={choice}
                    value={`Theme: ${label}`}
                    onSelect={() => {
                      run(() => {
                        setThemeChoice(choice);
                      });
                    }}
                  >
                    <Icon aria-hidden />
                    Theme: {label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </PaletteContext>
  );
}
