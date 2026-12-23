// Welcome / first run (IA #1, spec §4 "First run", decision 0041): outside the shell. Pick the UI
// language, then create, open or try the example data. Every outcome that isn't an open folder
// shows inline under the choice that caused it, never as a dialog (wireframe 01).
import type { ActionResult, CreateFolderErrorCode, StartProblem } from '@career-aid/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionButton, type NoticeAction } from '@/components/app/action-button';
import { LanguageSwitch } from '@/components/app/language-switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { APP_MONOGRAM, APP_NAME } from '@/lib/app-name';
import { getLanguage } from '@/lib/language';
import { systemInfoQuery } from '@/lib/system';
import { applyResult, pageAfterOpen, workspaceStateQuery } from '@/lib/workspace';
import { trpc } from '@/trpc';

export const Route = createFileRoute('/welcome')({ component: Welcome });

type Choice = 'create' | 'open' | 'demo';
type Action = 'create' | 'open' | 'openDemo' | 'recreateManifest' | 'takeOver';
type NextPage = '/' | '/repair';

/** Which choice a notice shows under. */
const CHOICE: Record<Action, Choice> = {
  create: 'create',
  open: 'open',
  openDemo: 'demo',
  recreateManifest: 'open',
  takeOver: 'open',
};

/** What the last action left to say: a result that opened nothing, a warning, or a failure. */
type Notice = { from: Action } & (
  | { kind: 'result'; result: Exclude<ActionResult, { outcome: 'opened' | 'cancelled' }> }
  | { kind: 'git-remote'; next: NextPage }
  | { kind: 'failed' }
);

function run(action: Action): Promise<ActionResult> {
  const language = getLanguage();
  switch (action) {
    case 'create':
      return trpc.workspace.create.mutate({ language });
    case 'recreateManifest':
      return trpc.workspace.recreateManifest.mutate({ language });
    default:
      return trpc.workspace[action].mutate();
  }
}

type T = ReturnType<typeof useTranslation>['t'];

function Welcome() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const session = useQuery(workspaceStateQuery);
  const info = useQuery(systemInfoQuery);
  const [notice, setNotice] = useState<Notice | null>(null);

  const action = useMutation({
    mutationKey: ['workspace', 'welcome'],
    mutationFn: run,
    onMutate: () => {
      setNotice(null);
    },
    onSuccess: async (result, from) => {
      await applyResult(client, result);
      if (result.outcome === 'cancelled') return;
      if (result.outcome !== 'opened') {
        setNotice({ from, kind: 'result', result });
        return;
      }
      const next = pageAfterOpen(result.state);
      if (result.warnings.includes('git-remote')) {
        setNotice({ from, kind: 'git-remote', next });
        return;
      }
      await navigate({ to: next });
    },
    onError: (_error, from) => {
      setNotice({ from, kind: 'failed' });
    },
  });
  const busy = action.isPending;
  // After a create that warned, the new folder is open: only Continue leads on, so another choice
  // can't close it unseen.
  const choicesBusy = busy || notice?.kind === 'git-remote';
  const under = (choice: Choice) =>
    notice && CHOICE[notice.from] === choice ? (
      <NoticeAlert
        notice={notice}
        busy={busy}
        onAction={(next) => {
          action.mutate(next);
        }}
        onContinue={(to) => void navigate({ to })}
      />
    ) : null;

  const last = session.data?.status === 'none' ? session.data.lastFolder : null;

  return (
    <main className="grid min-h-screen place-items-center overflow-y-auto p-10">
      <div className="flex w-full max-w-[520px] flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-card-title">
            <span
              aria-hidden
              className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground"
            >
              {APP_MONOGRAM}
            </span>
            {APP_NAME}
          </div>
          <LanguageSwitch />
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="text-page-title">{t('welcome.title')}</h1>
          <p className="text-muted-foreground">{t('welcome.intro')}</p>
        </div>

        {last && (
          <Alert role="status">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>{t('welcome.lastFolder.title', { name: last.name })}</AlertTitle>
            <AlertDescription>{lastFolderText(t, last.problem)}</AlertDescription>
          </Alert>
        )}

        <ChoiceCard
          id="welcome-create"
          title={t('welcome.create.title')}
          hint={t('welcome.create.hint')}
          button={
            <Button
              focusableWhenDisabled
              disabled={choicesBusy}
              onClick={() => {
                action.mutate('create');
              }}
            >
              {t('welcome.create.action')}
            </Button>
          }
        >
          {under('create')}
        </ChoiceCard>

        <ChoiceCard
          id="welcome-open"
          title={t('welcome.open.title')}
          hint={t('welcome.open.hint')}
          button={
            <Button
              variant="outline"
              focusableWhenDisabled
              disabled={choicesBusy}
              onClick={() => {
                action.mutate('open');
              }}
            >
              {t('welcome.open.action')}
            </Button>
          }
        >
          {under('open')}
        </ChoiceCard>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4 text-caption">
            <Button
              variant="link"
              className="h-auto p-0"
              focusableWhenDisabled
              disabled={choicesBusy}
              onClick={() => {
                action.mutate('openDemo');
              }}
            >
              {t('welcome.demo')}
            </Button>
            <span className="text-muted-foreground">
              {info.data
                ? t('welcome.footer', { version: info.data.version })
                : t('welcome.footerNoVersion')}
            </span>
          </div>
          {under('demo')}
        </div>
      </div>
    </main>
  );
}

function ChoiceCard({
  id,
  title,
  hint,
  button,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  button: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 id={id} className="font-semibold">
            {title}
          </h2>
          <p className="text-caption text-muted-foreground">{hint}</p>
        </div>
        {button}
      </div>
      {children}
    </section>
  );
}

function NoticeAlert({
  notice,
  busy,
  onAction,
  onContinue,
}: {
  notice: Notice;
  busy: boolean;
  onAction: (action: 'recreateManifest' | 'takeOver') => void;
  onContinue: (to: NextPage) => void;
}) {
  const { t } = useTranslation();
  const { title, description, action } = noticeText(t, notice, {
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

interface NoticeText {
  title: string;
  description?: string;
  action?: NoticeAction;
}

function noticeText(
  t: T,
  notice: Notice,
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
    // Only the switcher sends `switchTo`, which `not-known` answers; here it means the same.
    case 'not-known':
    case 'nothing-to-do':
      return { title: t('welcome.notice.nothingToDo') };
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

function lastFolderText(t: T, problem: StartProblem): string {
  switch (problem) {
    case 'not-a-data-folder':
      return t('welcome.lastFolder.notADataFolder');
    case 'manifest-missing':
      return t('welcome.lastFolder.manifestMissing');
    case 'manifest-invalid':
      return t('welcome.lastFolder.manifestInvalid');
    case 'locked-needs-migration':
      return t('welcome.lastFolder.lockedNeedsMigration');
    case 'failed':
      return t('welcome.lastFolder.failed');
  }
}
