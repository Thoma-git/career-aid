// What a workspace action that opened nothing has to say (decisions 0041, 0044): the welcome
// screen shows it under the choice that caused it, the shell in a dialog over the open workspace.
// Each says what happened and offers the one action that helps (Recreate, Take over, Continue).
import type { CreateFolderErrorCode, SwitchResult } from '@career-aid/core';
import { TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

import { ActionButton, type NoticeAction } from './action-button';

export type NextPage = '/' | '/repair';

/** A result that opened nothing, a warning after a create that opened, or a failure. */
export type WorkspaceNotice =
  | { kind: 'result'; result: Exclude<SwitchResult, { outcome: 'opened' | 'cancelled' }> }
  | { kind: 'git-remote'; next: NextPage }
  | { kind: 'failed' };

type T = ReturnType<typeof useTranslation>['t'];

interface NoticeHandlers {
  busy: boolean;
  onAction: (action: 'recreateManifest' | 'takeOver') => void;
  onContinue: (to: NextPage) => void;
}

/** What a notice says, with its one action wired to the handlers; null for no notice. */
export function useNoticeText(
  notice: WorkspaceNotice | null,
  { busy, onAction, onContinue }: NoticeHandlers,
): NoticeText | null {
  const { t } = useTranslation();
  if (!notice) return null;
  return noticeText(t, notice, {
    recreate: {
      label: t('welcome.notice.manifest.action'),
      run: () => {
        onAction('recreateManifest');
      },
      busy,
    },
    takeOver: {
      label: t('banner.takeOver'),
      run: () => {
        onAction('takeOver');
      },
      busy,
    },
    continue: (to) => ({
      label: t('welcome.notice.gitRemote.action'),
      run: () => {
        onContinue(to);
      },
      busy: false,
    }),
  });
}

export function NoticeAlert({ notice, ...handlers }: { notice: WorkspaceNotice } & NoticeHandlers) {
  const text = useNoticeText(notice, handlers);
  if (!text) return null;
  const { title, description, action } = text;
  return (
    <Alert className="border-feedback-warning-border bg-feedback-warning-bg">
      <TriangleAlertIcon aria-hidden className="text-feedback-warning-fg" />
      <AlertTitle>{title}</AlertTitle>
      {(description ?? action) && (
        <AlertDescription className="flex flex-col items-start gap-2 text-foreground-secondary">
          {description && <span>{description}</span>}
          {action && <ActionButton action={action} />}
        </AlertDescription>
      )}
    </Alert>
  );
}

export interface NoticeText {
  title: string;
  description?: string;
  action?: NoticeAction;
}

function noticeText(
  t: T,
  notice: WorkspaceNotice,
  actions: {
    recreate: NoticeAction;
    takeOver: NoticeAction;
    continue: (to: NextPage) => NoticeAction;
  },
): NoticeText {
  if (notice.kind === 'failed') return { title: t('workspace.failed') };
  if (notice.kind === 'git-remote') {
    return {
      title: t('welcome.notice.gitRemote.title'),
      description: t('welcome.notice.gitRemote.description'),
      action: actions.continue(notice.next),
    };
  }
  const { result } = notice;
  switch (result.outcome) {
    case 'refused':
      return refusedText(t, result.code);
    case 'not-a-data-folder':
      return {
        title: t('welcome.notice.notADataFolder.title'),
        description: t('welcome.notice.notADataFolder.description'),
      };
    case 'manifest-missing':
      return {
        title: t('welcome.notice.manifestMissing.title'),
        description: t('welcome.notice.manifest.description'),
        action: actions.recreate,
      };
    case 'manifest-invalid':
      return {
        title: t('welcome.notice.manifestInvalid.title'),
        description: t('welcome.notice.manifest.description'),
        action: actions.recreate,
      };
    case 'in-use':
      return {
        title: t('welcome.notice.inUse.title'),
        description: t('welcome.notice.inUse.description'),
      };
    case 'locked-needs-migration':
    case 'still-locked':
      return {
        title:
          result.reason.kind === 'held-elsewhere'
            ? t('welcome.notice.locked.elsewhere', { host: result.reason.holder.hostname })
            : t('welcome.notice.locked.here'),
        description: t('welcome.notice.locked.description'),
        action: actions.takeOver,
      };
    case 'nothing-to-do':
      return { title: t('welcome.notice.nothingToDo') };
    case 'not-known':
      return {
        title: t('workspace.notice.notKnown.title'),
        description: t('workspace.notice.notKnown.description'),
      };
  }
}

function refusedText(t: T, code: CreateFolderErrorCode): NoticeText {
  switch (code) {
    case 'inside-app':
      return {
        title: t('welcome.notice.refused.insideApp.title'),
        description: t('welcome.notice.refused.insideApp.description'),
      };
    case 'not-empty':
      return {
        title: t('welcome.notice.refused.notEmpty.title'),
        description: t('welcome.notice.refused.notEmpty.description'),
      };
    case 'already-data-folder':
      return {
        title: t('welcome.notice.refused.alreadyDataFolder.title'),
        description: t('welcome.notice.refused.alreadyDataFolder.description'),
      };
    case 'not-a-directory':
      return {
        title: t('welcome.notice.refused.notADirectory.title'),
        description: t('welcome.notice.refused.notADirectory.description'),
      };
    case 'locked':
      return {
        title: t('welcome.notice.refused.locked.title'),
        description: t('welcome.notice.refused.locked.description'),
      };
  }
}
