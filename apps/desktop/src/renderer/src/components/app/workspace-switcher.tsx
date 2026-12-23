// The workspace switcher at the top of the sidebar (IA §5, components.md `WorkspaceSwitcher`): a
// card with the accent stripe, the workspace's name and its folder, which opens a menu of the
// known workspaces, Open another folder…, Create a new workspace… and Manage workspaces.
// Collapsed, the card keeps the stripe and the name's first letter.
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  CheckIcon,
  ChevronsUpDownIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  SettingsIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  knownWorkspacesQuery,
  middleTruncate,
  workspaceName,
  workspaceStateQuery,
} from '@/lib/workspace';

import { useWorkspaceAction, useWorkspaceBusy } from './workspace-actions';
import { WorkspaceStripe } from './workspace-stripe';

const COLLAPSED = 'collapsed:sr-only';
/** About as many characters as fit the sidebar card's second line. */
const PATH_CHARS = 18;

export function WorkspaceSwitcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const runAction = useWorkspaceAction();
  const busy = useWorkspaceBusy();
  const { data: state } = useQuery(workspaceStateQuery);
  const known = useQuery(knownWorkspacesQuery);
  // Inside the shell a folder is open; the shell leaves for the welcome screen otherwise.
  if (state?.status !== 'open') return null;
  const name = workspaceName(state);
  const others = (known.data ?? []).filter((workspace) => !workspace.open);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-left outline-none transition-colors duration-(--duration-fast) hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted/60 collapsed:w-auto collapsed:gap-1.5 collapsed:px-1.5 collapsed:py-2" />
          }
        >
          <WorkspaceStripe accent={state.accent} className="h-8" />
          <span aria-hidden className="hidden w-4 text-center font-semibold collapsed:block">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className={`flex min-w-0 flex-1 flex-col ${COLLAPSED}`}>
            <span className="truncate font-semibold text-foreground">{name}</span>
            {state.demo ? (
              <span className="truncate text-caption text-muted-foreground">
                {t('switcher.demoFolder')}
              </span>
            ) : (
              // The cut path is for the eye; the tooltip holds the whole one.
              <span aria-hidden className="truncate text-caption text-muted-foreground">
                {middleTruncate(state.root, PATH_CHARS)}
              </span>
            )}
            {/* The button is named by what it shows (WCAG 2.5.3), then what it does. */}
            <span className="sr-only">{t('switcher.hint')}</span>
          </span>
          <ChevronsUpDownIcon
            aria-hidden
            className={`size-4 flex-none text-muted-foreground ${COLLAPSED}`}
          />
        </TooltipTrigger>
        <TooltipContent side="right">{state.demo ? name : state.root}</TooltipContent>
      </Tooltip>

      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('switcher.workspaces')}</DropdownMenuLabel>
          {/* The open one first: it is where the person is. The demo isn't in the list. */}
          <DropdownMenuItem disabled className="opacity-100 data-disabled:opacity-100">
            <WorkspaceStripe accent={state.accent} className="h-7" />
            <MenuLines name={name} detail={t('switcher.openNow')} />
            <CheckIcon aria-hidden className="text-primary" />
          </DropdownMenuItem>
          {others.map((workspace) => (
            <DropdownMenuItem
              key={workspace.path}
              disabled={busy}
              onClick={() => {
                runAction({ kind: 'switch', workspace });
              }}
            >
              <WorkspaceStripe accent={workspace.accent} className="h-7" />
              <MenuLines
                name={workspace.name}
                detail={t('switcher.lastOpened', { date: new Date(workspace.lastOpenedAt) })}
              />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={busy}
          onClick={() => {
            runAction({ kind: 'open' });
          }}
        >
          <FolderOpenIcon aria-hidden />
          {t('switcher.openAnother')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={busy}
          onClick={() => {
            runAction({ kind: 'create' });
          }}
        >
          <FolderPlusIcon aria-hidden />
          {t('switcher.create')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void navigate({ to: '/settings/workspaces' })}>
          <SettingsIcon aria-hidden />
          {t('switcher.manage')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuLines({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate font-medium text-foreground">{name}</span>
      <span className="truncate text-caption text-muted-foreground">{detail}</span>
    </span>
  );
}
