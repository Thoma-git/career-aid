// The command palette (IA §5, components.md `command`): Go to every screen, and actions with
// their shortcuts. Jobs, applications and the other data groups join as their milestones land.
import { useNavigate } from '@tanstack/react-router';
import { LanguagesIcon } from 'lucide-react';
import { createContext, use, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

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
import { LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/language';
import { NAV_ITEMS } from '@/lib/nav';
import { IS_MAC, shortcutAction } from '@/lib/shortcuts';
import { setThemeChoice, THEME_CHOICES } from '@/lib/theme';

import { KeyHint } from './key-hint';
import { THEME_OPTIONS } from './theme-switch';

const PaletteContext = createContext<() => void>(() => undefined);

/** Opens the palette; the page header's search field uses it. */
export const useOpenPalette = () => use(PaletteContext);

/** Holds the palette and the global shortcuts for everything inside the shell. */
export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const openPalette = useCallback(() => {
    setOpen(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Held keys would toggle the palette over and over; handled or composing keys aren't ours.
      if (event.repeat || event.defaultPrevented || event.isComposing) return;
      const action = shortcutAction(event, IS_MAC);
      if (!action) return;
      event.preventDefault();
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
    setOpen(false);
    action();
  };

  return (
    <PaletteContext value={openPalette}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={t('palette.title')}
        description={t('palette.description')}
      >
        {/* A new key on every opening starts the search from the full list. */}
        <Command key={String(open)}>
          <CommandInput placeholder={t('palette.placeholder')} />
          <CommandList>
            <CommandEmpty>{t('palette.empty')}</CommandEmpty>
            <CommandGroup heading={t('palette.goTo')}>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const label = item.label(t);
                return (
                  <CommandItem
                    key={item.to}
                    value={t('palette.goToPlace', { place: label })}
                    onSelect={() => {
                      run(() => void navigate({ to: item.to }));
                    }}
                  >
                    <Icon aria-hidden />
                    {label}
                    {item.shortcut && (
                      <CommandShortcut>
                        <KeyHint shortcut={item.shortcut} />
                      </CommandShortcut>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandGroup heading={t('palette.actions')}>
              {THEME_CHOICES.map((choice) => {
                const { label, Icon } = THEME_OPTIONS[choice];
                const text = t('palette.theme', { theme: label(t) });
                return (
                  <CommandItem
                    key={choice}
                    value={text}
                    onSelect={() => {
                      run(() => {
                        setThemeChoice(choice);
                      });
                    }}
                  >
                    <Icon aria-hidden />
                    {text}
                  </CommandItem>
                );
              })}
              {LANGUAGES.map((language) => {
                const text = t('palette.language', { language: LANGUAGE_NAMES[language] });
                return (
                  <CommandItem
                    key={language}
                    value={text}
                    onSelect={() => {
                      run(() => {
                        setLanguage(language);
                      });
                    }}
                  >
                    <LanguagesIcon aria-hidden />
                    {text}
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
