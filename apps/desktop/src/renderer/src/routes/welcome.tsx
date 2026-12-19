// Welcome / first run (IA #1, spec §4 "First run", decision 0041): outside the shell. Pick the UI
// language, then create, open or try the example data. Every outcome that isn't an open folder
// shows inline under the choice that caused it, never as a dialog (wireframe 01).
import type { ActionResult } from '@career-aid/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LanguageSwitch } from '@/components/app/language-switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { APP_MONOGRAM, APP_NAME } from '@/lib/app-name';
import { getLanguage } from '@/lib/language';
import { applyResult, pageAfterOpen, workspaceStateQuery } from '@/lib/workspace';
import { trpc } from '@/trpc';

export const Route = createFileRoute('/welcome')({ component: Welcome });

type Choice = 'create' | 'open' | 'demo';
type Action = 'create' | 'open' | 'openDemo' | 'recreateManifest' | 'takeOver';

/** Which choice a result belongs under. */
const CHOICE: Record<Action, Choice> = {
  create: 'create',
  open: 'open',
  openDemo: 'demo',
  recreateManifest: 'open',
  takeOver: 'open',
};

/** What the last action left to say: a result that opened nothing, a warning, or a failure. */
type Notice = { choice: Choice } & (
  | {
      kind: 'result';
      from: Action;
      result: Exclude<ActionResult, { outcome: 'opened' | 'cancelled' }>;
    }
  | { kind: 'git-remote'; next: '/' | '/repair' }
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

function Welcome() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const session = useQuery(workspaceStateQuery);
  const info = useQuery({
    queryKey: ['system', 'info'],
    queryFn: () => trpc.system.info.query(),
    staleTime: Infinity,
  });
  const [notice, setNotice] = useState<Notice | null>(null);

  const action = useMutation({
    mutationKey: ['workspace', 'welcome'],
    mutationFn: run,
    onMutate: () => {
      setNotice(null);
    },
    onSuccess: async (result, name) => {
      await applyResult(client, result);
      const choice = CHOICE[name];
      if (result.outcome === 'cancelled') return;
      if (result.outcome !== 'opened') {
        setNotice({ choice, kind: 'result', from: name, result });
        return;
      }
      const next = pageAfterOpen(result.state);
      if (result.warnings.includes('git-remote')) {
        setNotice({ choice, kind: 'git-remote', next });
        return;
      }
      await navigate({ to: next });
    },
    onError: (_error, name) => {
      setNotice({ choice: CHOICE[name], kind: 'failed' });
    },
  });
  const busy = action.isPending;
  // After a create that warned, the new folder is open: only Continue leads on, so another choice
  // can't close it unseen.
  const choicesBusy = busy || notice?.kind === 'git-remote';
  const under = (choice: Choice) =>
    notice?.choice === choice ? (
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
            <AlertDescription>
              {last.problem === 'not-a-data-folder' && t('welcome.lastFolder.notADataFolder')}
              {last.problem === 'manifest-missing' && t('welcome.lastFolder.manifestMissing')}
              {last.problem === 'manifest-invalid' && t('welcome.lastFolder.manifestInvalid')}
              {last.problem === 'locked-needs-migration' &&
                t('welcome.lastFolder.lockedNeedsMigration')}
              {last.problem === 'failed' && t('welcome.lastFolder.failed')}
            </AlertDescription>
          </Alert>
        )}

        <section
          aria-labelledby="welcome-create"
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <h2 id="welcome-create" className="font-semibold">
                {t('welcome.create.title')}
              </h2>
              <p className="text-caption text-muted-foreground">{t('welcome.create.hint')}</p>
            </div>
            <Button
              focusableWhenDisabled
              disabled={choicesBusy}
              onClick={() => {
                action.mutate('create');
              }}
            >
              {t('welcome.create.action')}
            </Button>
          </div>
          {under('create')}
        </section>

        <section
          aria-labelledby="welcome-open"
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <h2 id="welcome-open" className="font-semibold">
                {t('welcome.open.title')}
              </h2>
              <p className="text-caption text-muted-foreground">{t('welcome.open.hint')}</p>
            </div>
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
          </div>
          {under('open')}
        </section>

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

function NoticeAlert({
  notice,
  busy,
  onAction,
  onContinue,
}: {
  notice: Notice;
  busy: boolean;
  onAction: (action: 'recreateManifest' | 'takeOver') => void;
  onContinue: (to: '/' | '/repair') => void;
}) {
  const { t } = useTranslation();
  let title: string;
  let description: string | null = null;
  let button: React.ReactNode = null;

  if (notice.kind === 'failed') {
    title = t('workspace.failed');
  } else if (notice.kind === 'git-remote') {
    title = t('welcome.notice.gitRemote.title');
    description = t('welcome.notice.gitRemote.description');
    button = (
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          onContinue(notice.next);
        }}
      >
        {t('welcome.notice.gitRemote.action')}
      </Button>
    );
  } else {
    const { result } = notice;
    switch (result.outcome) {
      case 'refused':
        title = refusedTitle(t, result.code);
        description = refusedDescription(t, result.code);
        break;
      case 'not-a-data-folder':
        title = t('welcome.notice.notADataFolder.title');
        description = t('welcome.notice.notADataFolder.description');
        break;
      case 'manifest-missing':
      case 'manifest-invalid':
        title =
          result.outcome === 'manifest-missing'
            ? t('welcome.notice.manifestMissing.title')
            : t('welcome.notice.manifestInvalid.title');
        description = t('welcome.notice.manifest.description');
        button = (
          <Button
            size="sm"
            variant="outline"
            focusableWhenDisabled
            disabled={busy}
            onClick={() => {
              onAction('recreateManifest');
            }}
          >
            {t('welcome.notice.manifest.action')}
          </Button>
        );
        break;
      case 'still-locked':
      case 'locked-needs-migration':
        // Writing a new manifest found the folder in use: there is no lock to take over.
        if (result.outcome === 'still-locked' && notice.from === 'recreateManifest') {
          title = t('welcome.notice.inUse.title');
          description = t('welcome.notice.inUse.description');
          break;
        }
        title =
          result.reason.kind === 'held-elsewhere'
            ? t('welcome.notice.locked.elsewhere', { host: result.reason.holder.hostname })
            : t('welcome.notice.locked.here');
        description = t('welcome.notice.locked.description');
        button = (
          <Button
            size="sm"
            variant="outline"
            focusableWhenDisabled
            disabled={busy}
            onClick={() => {
              onAction('takeOver');
            }}
          >
            {t('banner.takeOver')}
          </Button>
        );
        break;
      case 'nothing-to-do':
        title = t('welcome.notice.nothingToDo');
        break;
    }
  }

  return (
    <Alert variant="default" className="border-feedback-warning-border bg-feedback-warning-bg">
      <TriangleAlertIcon aria-hidden className="text-feedback-warning-fg" />
      <AlertTitle>{title}</AlertTitle>
      {(description ?? button) && (
        <AlertDescription className="flex flex-col items-start gap-2 text-foreground-secondary">
          {description && <span>{description}</span>}
          {button}
        </AlertDescription>
      )}
    </Alert>
  );
}

type T = ReturnType<typeof useTranslation>['t'];
type RefusedCode = Extract<ActionResult, { outcome: 'refused' }>['code'];

function refusedTitle(t: T, code: RefusedCode): string {
  switch (code) {
    case 'inside-app':
      return t('welcome.notice.refused.insideApp.title');
    case 'not-empty':
      return t('welcome.notice.refused.notEmpty.title');
    case 'already-data-folder':
      return t('welcome.notice.refused.alreadyDataFolder.title');
    case 'not-a-directory':
      return t('welcome.notice.refused.notADirectory.title');
    case 'locked':
      return t('welcome.notice.refused.locked.title');
  }
}

function refusedDescription(t: T, code: RefusedCode): string {
  switch (code) {
    case 'inside-app':
      return t('welcome.notice.refused.insideApp.description');
    case 'not-empty':
      return t('welcome.notice.refused.notEmpty.description');
    case 'already-data-folder':
      return t('welcome.notice.refused.alreadyDataFolder.description');
    case 'not-a-directory':
      return t('welcome.notice.refused.notADirectory.description');
    case 'locked':
      return t('welcome.notice.refused.locked.description');
  }
}
