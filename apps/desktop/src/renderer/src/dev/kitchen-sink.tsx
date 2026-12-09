// Dev builds only (see App.tsx): every design-system component and token on one page,
// to check them in light and dark. English only; it never ships.
import { SearchIcon } from 'lucide-react';
import { useState } from 'react';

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

const BUTTON_VARIANTS = [
  'default',
  'secondary',
  'outline',
  'ghost',
  'destructive',
  'link',
] as const;
const BADGE_VARIANTS = ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const;

const UI_COLOURS = [
  'background',
  'foreground',
  'foreground-secondary',
  'card',
  'popover',
  'primary',
  'secondary',
  'muted',
  'muted-foreground',
  'accent',
  'destructive',
  'border',
  'input',
  'ring',
  'divider',
  'link',
  'sidebar',
];

/** Semantic sets drawn as chips: `--<set>-<state>-{fg,bg,border}` (the `:root` names; `@theme inline` emits no `--color-*`). */
const CHIP_SETS: Record<string, string[]> = {
  fit: ['strong', 'good', 'partial', 'weak'],
  readiness: ['not-reviewed', 'needs-work', 'approved', 'edited-after-approval'],
  status: [
    'interested',
    'preparing',
    'submitted',
    'in-process',
    'offer',
    'accepted',
    'rejected',
    'withdrawn',
    'ghosted',
    'closed',
  ],
  filter: ['pass', 'fail', 'unknown'],
  coverage: ['covered', 'partly', 'not-covered'],
  checklist: ['missing', 'available', 'needs-update', 'ready', 'not-applicable'],
  diff: ['added', 'removed'],
  feedback: ['dismiss', 'success', 'warning', 'error', 'local'],
};

const ROUNDS = ['passed', 'failed', 'current', 'planned', 'unknown', 'cancelled'];
const WORKSPACES = ['indigo', 'teal', 'graphite', 'plum', 'ochre', 'rose', 'sky', 'olive'];

const TYPE_SCALE = [
  'text-page-title',
  'text-dialog-title',
  'text-section-title',
  'text-card-title',
  'text-body-strong',
  'text-body',
  'text-table',
  'text-badge',
  'text-caption',
];
const RADII = [
  'rounded-xs',
  'rounded-sm',
  'rounded-md',
  'rounded-lg',
  'rounded-xl',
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

function Chip({ set, state }: { set: string; state: string }) {
  return (
    <span
      className="text-badge rounded-sm border px-2 py-0.5"
      style={{
        color: `var(--${set}-${state}-fg)`,
        background: `var(--${set}-${state}-bg)`,
        borderColor: `var(--${set}-${state}-border)`,
      }}
    >
      {state}
    </span>
  );
}

function Swatch({ colour }: { colour: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="size-6 rounded-sm border" style={{ background: `var(--${colour})` }} />
      <code className="text-caption">{colour}</code>
    </div>
  );
}

export default function KitchenSink() {
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 p-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-page-title">Kitchen sink</h1>
        <ThemeSwitch />
      </header>

      <Section title="Buttons">
        <div className="flex flex-wrap gap-2">
          {BUTTON_VARIANTS.map((variant) => (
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
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap gap-2">
          {BADGE_VARIANTS.map((variant) => (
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

      <Section title="Interface colours">
        <div className="grid grid-cols-3 gap-2">
          {UI_COLOURS.map((colour) => (
            <Swatch key={colour} colour={colour} />
          ))}
        </div>
      </Section>

      {Object.entries(CHIP_SETS).map(([set, states]) => (
        <Section key={set} title={`Colours: ${set}`}>
          <div className="flex flex-wrap gap-2">
            {states.map((state) => (
              <Chip key={state} set={set} state={state} />
            ))}
          </div>
        </Section>
      ))}

      <Section title="Colours: rounds and workspaces">
        <div className="flex flex-wrap gap-3">
          {ROUNDS.map((round) => (
            <span
              key={round}
              className="text-caption flex size-16 items-center justify-center rounded-full border-2"
              style={{
                background: `var(--rounds-${round}-fill)`,
                borderColor: `var(--rounds-${round}-border)`,
                color: `var(--rounds-${round}-icon)`,
              }}
            >
              {round}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {WORKSPACES.map((workspace) => (
            <Swatch key={workspace} colour={`workspace-${workspace}`} />
          ))}
        </div>
      </Section>
    </main>
  );
}
