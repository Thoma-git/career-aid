// What the person is looking for (IA #18, spec §6 step 5, decision 0048): the wizard while there are
// no criteria yet, then its groups as one form with the weights.
import type { Criteria, CriteriaRefusal, MasterProfile } from '@career-aid/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { TargetIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import {
  PayFields,
  PlaceFields,
  RoleFields,
  WeightFields,
} from '@/components/app/profile/criteria-fields';
import { FormScopeProvider } from '@/components/app/profile/fields';
import {
  GRID,
  PageRail,
  SaveStatus,
  UnreadableState,
  WIDE,
} from '@/components/app/profile/page-frame';
import { useAutosave } from '@/components/app/profile/use-autosave-form';
import { useKept } from '@/components/app/profile/use-kept';
import { Refused, useSaver } from '@/components/app/profile/use-saver';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { criteriaKind, editedCriteria, keepSalaryChoices, NO_CRITERIA } from '@/lib/criteria-form';
import { criteriaQuery } from '@/lib/criteria-query';
import { type CriteriaGroup, GROUP_LABELS, GROUPS, groupSummary } from '@/lib/criteria-text';
import { navItem } from '@/lib/nav';
import { profileQuery } from '@/lib/profile-query';
import { workspaceStateQuery } from '@/lib/workspace';
import { trpc } from '@/trpc';

export const Route = createFileRoute('/profile/criteria')({ component: CriteriaPage });

function CriteriaPage() {
  const { data: state } = useQuery(workspaceStateQuery);
  // The key starts afresh when another workspace opens, so no form carries text over into it.
  return state?.status === 'open' ? (
    <CriteriaContent key={state.root} root={state.root} readOnly={state.readOnly !== null} />
  ) : null;
}

function CriteriaContent({ root, readOnly }: { root: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const { data, isError } = useQuery(criteriaQuery(root));
  const { data: read } = useQuery(profileQuery(root));
  const profile = read?.outcome === 'loaded' ? read.profile : null;
  const [wizard, setWizard] = useState(false);
  const loaded = data?.outcome === 'loaded' ? data.criteria : null;
  const { shown, unreadable } = useKept(loaded, data?.outcome === 'refused');
  // Once open, the editor stays: a file removed outside the app must not take unsaved text away.
  const [opened, setOpened] = useState(false);
  if (shown && !opened) setOpened(true);

  return (
    <>
      <PageHeader title={navItem('/profile').label(t)} />
      <div className={GRID}>
        <PageRail profile={profile} page="criteria" />
        <div className={WIDE}>
          {shown || opened || wizard ? (
            <CriteriaEditor
              root={root}
              criteria={shown}
              languages={profile?.languages ?? []}
              readOnly={readOnly}
              unreadable={unreadable}
              wizard={wizard}
              onDone={() => {
                setWizard(false);
              }}
            />
          ) : isError ? (
            <p role="alert">{t('workspace.failed')}</p>
          ) : !data ? (
            <Skeleton className="h-64 w-full" />
          ) : data.outcome === 'refused' ? (
            <UnreadableState title={t('criteria.unreadable')} />
          ) : (
            <EmptyState
              icon={TargetIcon}
              title={t('criteria.empty.title')}
              description={t('criteria.empty.description')}
              action={
                readOnly ? null : (
                  <Button
                    onClick={() => {
                      setWizard(true);
                    }}
                  >
                    {t('criteria.empty.action')}
                  </Button>
                )
              }
            />
          )}
        </div>
      </div>
    </>
  );
}

function CriteriaEditor({
  root,
  criteria,
  languages,
  readOnly,
  unreadable,
  wizard,
  onDone,
}: {
  root: string;
  /** Null until the first answer is saved. */
  criteria: Criteria | null;
  languages: MasterProfile['languages'];
  readOnly: boolean;
  unreadable: boolean;
  wizard: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { queryKey } = criteriaQuery(root);
  const { saver, dialog } = useSaver<Criteria | null, Criteria, null, CriteriaRefusal>(root, {
    name: 'criteria',
    queryKey,
    read: async () => {
      const now = await trpc.criteria.get.query();
      if (now.outcome === 'refused') throw new Refused(now.code);
      return now.criteria;
    },
    write: async (edit) => {
      const result = await trpc.criteria.save.mutate(edit);
      if (result.outcome === 'refused') throw new Refused(result.code);
      return { doc: result.criteria, saved: null };
    },
    show: (doc) => {
      client.setQueryData(queryKey, { outcome: 'loaded', criteria: doc });
    },
  });
  const stored = criteria ?? NO_CRITERIA;
  const { control, errors, commit, settle } = useAutosave({
    saver,
    kind: criteriaKind,
    item: stored,
    adjust: keepSalaryChoices,
    toEdit: (doc: Criteria | null, _id, form, base) => editedCriteria(doc, form, base),
  });

  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const started = useRef(wizard);
  useEffect(() => {
    // The button that led here is gone: the focus goes to what it opened.
    if (started.current) heading.current?.focus();
  }, [step, wizard]);

  const goTo = async (next: number) => {
    if (await settle()) setStep(next);
  };
  const finish = async () => {
    // Without a single answer there is still a file: the person has seen the questions.
    if ((await settle()) && (await saver.run({ edit: (doc) => doc ?? NO_CRITERIA }))) onDone();
  };

  const fields: Record<CriteriaGroup, React.ReactNode> = {
    role: <RoleFields />,
    place: <PlaceFields languages={languages} />,
    pay: <PayFields />,
  };
  const last = step === GROUPS.length - 1;
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2
          ref={wizard ? undefined : heading}
          tabIndex={-1}
          className="text-section-title outline-none"
        >
          {t('criteria.heading')}
        </h2>
        <p className="text-muted-foreground">{t('criteria.description')}</p>
      </div>
      <div className="mt-4">
        <SaveStatus
          state={saver}
          unreadable={t('profile.status.unreadable', { file: 'criteria.yaml' })}
        />
      </div>
      {unreadable && (
        <p role="alert" className="text-feedback-warning-fg">
          {t('profile.status.unreadable', { file: 'criteria.yaml' })}
        </p>
      )}
      <FormScopeProvider value={{ control, errors, commit, readOnly }}>
        {GROUPS.map((group, index) => {
          const label = GROUP_LABELS[group](t);
          const open = !wizard || index === step;
          return (
            <section
              key={group}
              aria-label={label}
              className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3
                  ref={wizard && open ? heading : undefined}
                  tabIndex={-1}
                  className="text-card-title outline-none"
                >
                  {wizard ? t('criteria.wizard.step', { number: index + 1, group: label }) : label}
                </h3>
                {wizard && index < step && (
                  <Button size="sm" variant="ghost" onClick={() => void goTo(index)}>
                    {t('criteria.wizard.edit')}
                    <span className="sr-only">{label}</span>
                  </Button>
                )}
                {wizard && index > step && (
                  <span className="text-muted-foreground">{t('criteria.wizard.later')}</span>
                )}
              </div>
              {open
                ? fields[group]
                : index < step && (
                    <p className="line-clamp-2 text-foreground-secondary">
                      {groupSummary(group, stored, t) || t('criteria.value.notSet')}
                    </p>
                  )}
            </section>
          );
        })}
        {!wizard && (
          <details className="rounded-lg border border-border bg-card p-5">
            <summary className="cursor-pointer rounded-sm text-card-title outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              {t('criteria.weights.title')}
            </summary>
            <div className="mt-4 max-w-xl">
              <WeightFields />
            </div>
          </details>
        )}
        {/* Outside the section, which may be closed: it keeps the whole form from being saved. */}
        {!wizard && Object.keys(errors).some((name) => name.startsWith('weights')) && (
          <FieldError>{t('criteria.weights.blocked')}</FieldError>
        )}
      </FormScopeProvider>
      {wizard && (
        <div className="flex justify-end gap-2">
          {step > 0 && (
            <Button variant="outline" onClick={() => void goTo(step - 1)}>
              {t('criteria.wizard.back')}
            </Button>
          )}
          <Button onClick={() => void (last ? finish() : goTo(step + 1))}>
            {last ? t('criteria.wizard.finish') : t('criteria.wizard.continue')}
          </Button>
        </div>
      )}
      {dialog}
    </div>
  );
}
