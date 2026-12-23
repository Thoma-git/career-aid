// The Repair Center (IA #28, wireframe 28, spec §4, decision 0043): every issue the open found,
// with its actions. A resolved issue leaves the list and one status line says what happened; a
// failure stays on its card. The rest of the app keeps working, so nothing here blocks navigation.
import type { RepairAction, RepairResult } from '@career-aid/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { RepairIssueCard } from '@/components/app/repair-issue';
import { Button } from '@/components/ui/button';
import { navItem } from '@/lib/nav';
import { type Feedback, feedbackFor, type PageAction, repairListQuery } from '@/lib/repair';
import { workspaceStateQuery } from '@/lib/workspace';
import { trpc } from '@/trpc';

export const Route = createFileRoute('/repair')({ component: RepairCenter });

type PageFeedback = Extract<Feedback, { where: 'page' }>['what'];
type CardFeedback = Extract<Feedback, { where: 'card' }>['what'] | 'failed';

interface Run {
  action: PageAction;
  /** The issue; absent for Revalidate all. */
  id?: string;
}

function call({ action, id = '' }: Run): Promise<RepairResult> {
  switch (action) {
    case 'revalidate-all':
      return trpc.repair.revalidateAll.mutate();
    case 'apply-fix':
      return trpc.repair.applyFix.mutate({ id });
    // The newest backup or commit holding the file (owner's choice, 2026-12-23).
    case 'restore':
      return trpc.repair.restore.mutate({ id });
    case 'revalidate':
      return trpc.repair.revalidate.mutate({ id });
    // The dialog asked: that is what `confirmed` records.
    case 'discard':
      return trpc.repair.discard.mutate({ id, confirmed: true });
    case 'open':
    case 'show':
      return trpc.repair.reveal.mutate({ id, how: action });
  }
}

function RepairCenter() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery(repairListQuery);
  const [page, setPage] = useState<{ what: PageFeedback; left: number } | null>(null);
  const [card, setCard] = useState<{ id: string; what: CardFeedback } | null>(null);

  const repair = useMutation({
    mutationKey: ['repair'],
    mutationFn: call,
    onMutate: () => {
      setCard(null);
    },
    onSuccess: async (result, run) => {
      client.setQueryData(repairListQuery.queryKey, result.list);
      // The sidebar's count, the read-only banner and a closed folder are in the session's state.
      await client.invalidateQueries({ queryKey: workspaceStateQuery.queryKey });
      const feedback = feedbackFor(run.action, result.outcome);
      if (feedback?.where === 'closed') {
        await navigate({ to: '/welcome' });
      } else if (feedback?.where === 'page') {
        setPage({ what: feedback.what, left: result.list.issues.length });
      } else if (feedback?.where === 'card' && run.id !== undefined) {
        setCard({ id: run.id, what: feedback.what });
      }
    },
    onError: (_error, run) => {
      if (run.id !== undefined) setCard({ id: run.id, what: 'failed' });
      else setPage(null);
    },
  });
  const allFailed = repair.isError && repair.variables.id === undefined;

  const issues = list.data?.issues ?? [];
  const title = navItem('/repair').label(t);
  return (
    <>
      <PageHeader
        title={title}
        action={
          <Button
            variant="outline"
            focusableWhenDisabled
            disabled={repair.isPending || !list.data}
            onClick={() => {
              repair.mutate({ action: 'revalidate-all' });
            }}
          >
            {t('repair.revalidateAll')}
          </Button>
        }
      />
      {/* Always in the accessibility tree, so a screen reader hears each new result; empty, it takes no space. */}
      <p role="status" className="empty:sr-only">
        {page && pageText(page.what, page.left, t)}
        {allFailed && t('workspace.failed')}
      </p>
      {list.isError && <p role="alert">{t('workspace.failed')}</p>}
      {list.data &&
        (issues.length === 0 ? (
          <EmptyState
            icon={navItem('/repair').icon}
            title={t('repair.empty.title')}
            description={t('repair.empty.description')}
          />
        ) : (
          <section aria-label={title} className="flex flex-col gap-4">
            <p className="text-foreground-secondary">
              {list.data.readOnly ? t('repair.introReadOnly') : t('repair.intro')}
            </p>
            <div role="list" className="flex flex-col gap-3">
              {issues.map((issue) => (
                <RepairIssueCard
                  key={issue.id}
                  issue={issue}
                  feedback={card?.id === issue.id ? card.what : null}
                  busy={repair.isPending}
                  run={(action: RepairAction) => {
                    repair.mutate({ action, id: issue.id });
                  }}
                />
              ))}
            </div>
          </section>
        ))}
    </>
  );
}

function pageText(what: PageFeedback, left: number, t: TFunction): string {
  const remaining = t('repair.left', { count: left });
  switch (what) {
    case 'fixed':
      return t('repair.result.fixed', { remaining });
    case 'restored':
      return t('repair.result.restored', { remaining });
    case 'putBack':
      return t('repair.result.putBack', { remaining });
    case 'discarded':
      return t('repair.result.discarded', { remaining });
    case 'checked':
      return t('repair.result.checked', { remaining });
    case 'changed':
      return t('repair.result.changed', { remaining });
  }
}
