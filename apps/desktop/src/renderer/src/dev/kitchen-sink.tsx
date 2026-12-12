// Dev builds only (see App.tsx): every design-system component and token on one page,
// to check them in light and dark. English only; it never ships.
import { SearchIcon } from 'lucide-react';
import { useState } from 'react';

import { AiStatus } from '@/components/app/app-sidebar';
import { EmptyState } from '@/components/app/empty-state';
import { KeyHint } from '@/components/app/key-hint';
import { ThemeSwitch } from '@/components/app/theme-switch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import themeNames from '@/styles/theme-names.json';

const VARIANTS = ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const;

// Literal class names, so Tailwind sees them; kitchen-sink.test.ts checks them against the theme.
export const TYPE_SCALE = [
  'text-caption',
  'text-badge',
  'text-table',
  'text-body',
  'text-body-strong',
  'text-card-title',
  'text-section-title',
  'text-dialog-title',
  'text-page-title',
];
export const RADII = [
  'rounded-xs',
  'rounded-sm',
  'rounded-md',
  'rounded-lg',
  'rounded-xl',
  'rounded-2xl',
  'rounded-full',
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-section-title">{title}</h2>
      {children}
    </section>
  );
}

const SWATCH_SUFFIXES = { chip: ['fg', 'bg', 'border'], node: ['fill', 'border', 'icon'] };

/** A set's colours: `<state>-fg/bg/border` as chips, `<state>-fill/border/icon` as nodes, the rest as swatches. */
function ColourSet({ group, names }: { group: string; names: string[] }) {
  const bases = (first: string) =>
    names
      .filter((name) => name.endsWith(`-${first}`))
      .map((name) => name.slice(0, -first.length - 1));
  const chips = bases('fg');
  const nodes = bases('fill');
  const shown = new Set([
    ...chips.flatMap((base) => SWATCH_SUFFIXES.chip.map((suffix) => `${base}-${suffix}`)),
    ...nodes.flatMap((base) => SWATCH_SUFFIXES.node.map((suffix) => `${base}-${suffix}`)),
  ]);
  const label = (base: string) => base.replace(`${group}-`, '');

  return (
    <div className="flex flex-col gap-3">
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chips.map((base) => (
            <span
              key={base}
              className="text-badge rounded-sm border px-2 py-0.5"
              style={{
                color: `var(--${base}-fg)`,
                background: `var(--${base}-bg)`,
                borderColor: `var(--${base}-border)`,
              }}
            >
              {label(base)}
            </span>
          ))}
        </div>
      )}
      {nodes.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {nodes.map((base) => (
            <span
              key={base}
              className="text-caption flex size-16 items-center justify-center rounded-full border-2"
              style={{
                background: `var(--${base}-fill)`,
                borderColor: `var(--${base}-border)`,
                color: `var(--${base}-icon)`,
              }}
            >
              {label(base)}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {names
          .filter((name) => !shown.has(name))
          .map((name) => (
            <div key={name} className="flex items-center gap-2">
              <span className="size-6 rounded-sm border" style={{ background: `var(--${name})` }} />
              <code className="text-caption">{name}</code>
            </div>
          ))}
      </div>
    </div>
  );
}

export default function KitchenSink() {
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    // Rendered inside the shell (decision 0023), which holds the page's <main>.
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-page-title">Kitchen sink</h1>
        <ThemeSwitch />
      </header>

      <Section title="Buttons">
        <div className="flex flex-wrap gap-2">
          {VARIANTS.map((variant) => (
            <Button key={variant} variant={variant}>
              {variant}
            </Button>
          ))}
          <Button disabled>disabled</Button>
          <Tooltip>
            <TooltipTrigger render={<Button variant="outline" size="icon" aria-label="Search" />}>
              <SearchIcon aria-hidden />
            </TooltipTrigger>
            <TooltipContent>Search</TooltipContent>
          </Tooltip>
        </div>
        {/* The same variants on a card: secondary must stand apart from ghost on both surfaces (M1.0a). */}
        <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-4">
          {VARIANTS.map((variant) => (
            <Button key={variant} variant={variant}>
              {variant} on card
            </Button>
          ))}
        </div>
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap gap-2">
          {VARIANTS.map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
        </div>
      </Section>

      <Section title="Inputs">
        <div className="grid max-w-md gap-3">
          <Input aria-label="Plain input" placeholder="Plain input" />
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput aria-label="Search postings" placeholder="Search postings" />
          </InputGroup>
          <Input aria-label="Disabled input" placeholder="Disabled" disabled />
        </div>
      </Section>

      <Section title="Dialog and command palette">
        <div className="flex gap-2">
          <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>Open dialog</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Archive posting?</DialogTitle>
                <DialogDescription>
                  Jane Doe’s application to Example Ltd moves to the archive.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <DialogClose render={<Button />}>Archive</DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button
            variant="outline"
            onClick={() => {
              setPaletteOpen(true);
            }}
          >
            Open command palette
          </Button>
          <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen}>
            <Command>
              <CommandInput placeholder="Type a command" />
              <CommandList>
                <CommandEmpty>No results.</CommandEmpty>
                <CommandGroup heading="Go to">
                  <CommandItem>
                    Postings<CommandShortcut>G P</CommandShortcut>
                  </CommandItem>
                  <CommandItem>
                    Profile<CommandShortcut>G R</CommandShortcut>
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </CommandDialog>
        </div>
      </Section>

      <Section title="Shell">
        <div className="flex flex-wrap items-start gap-6">
          <div className="bg-sidebar flex w-56 flex-col rounded-lg border p-3">
            <AiStatus localOnly />
          </div>
          <div className="flex items-center gap-2">
            Open the palette with <KeyHint shortcut="K" />
          </div>
        </div>
        <div className="bg-card max-w-md rounded-lg border p-5">
          <EmptyState
            variant="card"
            icon={SearchIcon}
            title="Nothing here yet"
            description="One sentence on what will appear, and at most one next step."
          />
        </div>
      </Section>

      <Section title="Skeleton and separator">
        <div className="bg-card flex max-w-md flex-col gap-2 rounded-lg border p-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Separator className="my-2" />
          <Skeleton className="h-16 w-full" />
        </div>
      </Section>

      <Section title="Type scale">
        <div className="flex flex-col gap-1">
          {TYPE_SCALE.map((style) => (
            <p key={style} className={style}>
              {style.replace('text-', '')}: Jane Doe, Senior Analyst
            </p>
          ))}
        </div>
      </Section>

      <Section title="Radii">
        <div className="flex flex-wrap gap-3">
          {RADII.map((radius) => (
            <div key={radius} className={`bg-muted size-14 border ${radius}`} title={radius} />
          ))}
        </div>
      </Section>

      {Object.entries(themeNames.colours).map(([group, names]) => (
        <Section key={group} title={`Colours: ${group}`}>
          <ColourSet group={group} names={names} />
        </Section>
      ))}
    </div>
  );
}
