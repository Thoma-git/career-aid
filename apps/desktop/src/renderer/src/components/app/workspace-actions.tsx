// Switching workspaces inside the shell (spec §15, IA §5, decision 0044): switch to a known
// folder, open another, create a new one, and the Recreate or Take over a failed one offers. The
// workspace that is open stays open until the next one has opened; while a switch runs a short
// full-window progress state shows, and a result that opened nothing is said in a dialog.
import type { KnownWorkspace, SwitchResult } from '@career-aid/core';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { LoaderCircleIcon } from 'lucide-react';
import { createContext, use, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getLanguage } from '@/lib/language';
import { applyResult, knownWorkspacesQuery, pageAfterOpen } from '@/lib/workspace';
import { trpc } from '@/trpc';

import { noticeText, type WorkspaceNotice } from './workspace-notice';

export type WorkspaceAction =
  | { kind: 'switch'; workspace: KnownWorkspace }
  | { kind: 'open' | 'create' | 'recreateManifest' | 'takeOver' };

const MUTATION_KEY = ['workspace', 'switch'];

const ActionContext = createContext<(action: WorkspaceAction) => void>(() => undefined);

/** Runs a workspace action; the provider shows its progress and what it has to say. */
export const useWorkspaceAction = () => use(ActionContext);

/** Whether a workspace action is running, so its buttons can wait. */
export const useWorkspaceBusy = () => useIsMutating({ mutationKey: MUTATION_KEY }) > 0;

function run(action: WorkspaceAction): Promise<SwitchResult> {
  switch (action.kind) {
    case 'switch':
      return trpc.workspace.switchTo.mutate({ path: action.workspace.path });
    case 'create':
      return trpc.workspace.create.mutate({ language: getLanguage() });
    case 'recreateManifest':
      return trpc.workspace.recreateManifest.mutate({ language: getLanguage() });
    case 'takeOver':
      // Offered by the notice of an open that didn't work, not the open folder's banner.
      return trpc.workspace.takeOver.mutate({ target: 'offered' });
    case 'open':
      return trpc.workspace.open.mutate();
  }
}

export function WorkspaceActionsProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<WorkspaceNotice | null>(null);

  const action = useMutation({
    mutationKey: MUTATION_KEY,
    mutationFn: run,
    onSuccess: async (result) => {
      if (result.outcome === 'cancelled') return;
      if (result.outcome === 'not-known') {
        // The list changed elsewhere: show the one there is now.
        await client.invalidateQueries({ queryKey: knownWorkspacesQuery.queryKey });
        setNotice({ kind: 'result', result });
        return;
      }
      await applyResult(client, result);
      if (result.outcome !== 'opened') {
        setNotice({ kind: 'result', result });
        return;
      }
      const next = pageAfterOpen(result.state);
      if (result.warnings.includes('git-remote')) {
        setNotice({ kind: 'git-remote', next });
        return;
      }
      setNotice(null);
      await navigate({ to: next });
    },
    onError: () => {
      setNotice({ kind: 'failed' });
    },
  });

  // The pickers of Open and Create are the system's own windows: no progress over them.
  const opening =
    action.isPending && action.variables.kind !== 'open' && action.variables.kind !== 'create'
      ? action.variables
      : null;

  return (
    <ActionContext value={action.mutate}>
      {children}
      {opening && <SwitchProgress action={opening} />}
      <NoticeDialog
        notice={notice}
        busy={action.isPending}
        onAction={action.mutate}
        onClose={(next) => {
          setNotice(null);
          // After a create that warned, the new workspace is open: go to it either way.
          if (next) void navigate({ to: next });
        }}
      />
    </ActionContext>
  );
}

function SwitchProgress({ action }: { action: WorkspaceAction }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="fixed inset-0 z-50 grid place-items-center bg-background/85 backdrop-blur-xs"
    >
      <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-5 py-4 shadow-raised">
        <LoaderCircleIcon aria-hidden className="size-5 text-primary motion-safe:animate-spin" />
        <span className="font-medium">
          {action.kind === 'switch'
            ? t('workspace.switching', { name: action.workspace.name })
            : t('workspace.opening')}
        </span>
      </div>
    </div>
  );
}

function NoticeDialog({
  notice,
  busy,
  onAction,
  onClose,
}: {
  notice: WorkspaceNotice | null;
  busy: boolean;
  onAction: (action: WorkspaceAction) => void;
  onClose: (next: '/' | '/repair' | null) => void;
}) {
  const { t } = useTranslation();
  const next = notice?.kind === 'git-remote' ? notice.next : null;
  const text =
    notice &&
    noticeText(t, notice, {
      recreate: {
        label: t('welcome.notice.manifest.action'),
        run: () => {
          onAction({ kind: 'recreateManifest' });
        },
        busy,
      },
      takeOver: {
        label: t('banner.takeOver'),
        run: () => {
          onAction({ kind: 'takeOver' });
        },
        busy,
      },
      continue: (to) => ({
        label: t('welcome.notice.gitRemote.action'),
        run: () => {
          onClose(to);
        },
        busy: false,
      }),
    });
  return (
    <Dialog
      open={notice !== null}
      onOpenChange={(open) => {
        if (!open) onClose(next);
      }}
    >
      {text && (
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{text.title}</DialogTitle>
            {text.description && <DialogDescription>{text.description}</DialogDescription>}
          </DialogHeader>
          <DialogFooter>
            {/* Continue already leads on; a second way out would only repeat it. */}
            {next === null && (
              <DialogClose render={<Button variant="outline" />}>
                {t('workspace.close')}
              </DialogClose>
            )}
            {text.action && (
              <Button focusableWhenDisabled disabled={text.action.busy} onClick={text.action.run}>
                {text.action.label}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
