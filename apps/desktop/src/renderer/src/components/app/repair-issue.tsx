// One Repair Center issue (wireframe 28, components.md `item`): what is wrong, the file, where it
// went, the suggested fix, and its actions. Discard asks first in an alert-dialog, focus on Cancel.
import type { RepairAction, RepairIssue } from '@career-aid/core';
import { TriangleAlertIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { type Feedback, fieldPath, shownActions } from '@/lib/repair';

type CardFeedback = Extract<Feedback, { where: 'card' }>['what'];

export function RepairIssueCard({
  issue,
  feedback,
  busy,
  run,
}: {
  issue: RepairIssue;
  /** What the last action on this issue left to say, if anything. */
  feedback: CardFeedback | 'failed' | null;
  /** An action is running: every button waits, but keeps its focus. */
  busy: boolean;
  run: (action: RepairAction) => void;
}) {
  const { t } = useTranslation();
  const { title, details, fix } = describe(issue, t);
  // Issue ids hold paths, spaces included, so they can't be element ids.
  const titleId = useId();
  return (
    <Item
      variant="outline"
      role="listitem"
      aria-labelledby={titleId}
      className="items-start bg-card"
    >
      <ItemMedia>
        <TriangleAlertIcon aria-hidden className="size-4 text-feedback-warning-fg" />
      </ItemMedia>
      <ItemContent className="gap-2">
        <ItemTitle id={titleId} className="text-card-title">
          {title}
        </ItemTitle>
        <code className="w-fit rounded-sm bg-muted px-1.5 py-0.5 text-caption break-all select-text">
          {issue.path}
        </code>
        {details.map((line) => (
          <ItemDescription key={line} className="line-clamp-none text-foreground-secondary">
            {line}
          </ItemDescription>
        ))}
        {fix && (
          <p className="text-foreground">
            <span className="font-medium">{t('repair.fix.label')}</span> {fix}
          </p>
        )}
        {feedback && (
          <p role="alert" className="font-medium text-feedback-warning-fg">
            {cardText(feedback, t)}
          </p>
        )}
        <ItemActions className="mt-1 flex-wrap">
          {shownActions(issue).map((action) =>
            action === 'discard' ? (
              <DiscardButton key={action} issue={issue} busy={busy} run={run} />
            ) : (
              <Button
                key={action}
                size="sm"
                variant={action === 'apply-fix' ? 'default' : 'outline'}
                focusableWhenDisabled
                disabled={busy}
                onClick={() => {
                  run(action);
                }}
              >
                {actionLabel(action, t)}
              </Button>
            ),
          )}
        </ItemActions>
      </ItemContent>
    </Item>
  );
}

function DiscardButton({
  issue,
  busy,
  run,
}: {
  issue: RepairIssue;
  busy: boolean;
  run: (action: RepairAction) => void;
}) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button size="sm" variant="ghost" focusableWhenDisabled disabled={busy} />}
      >
        {t('repair.action.discard')}
      </AlertDialogTrigger>
      <AlertDialogContent initialFocus={cancel}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('repair.discard.title')}</AlertDialogTitle>
          <AlertDialogDescription>{discardText(issue, t)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel}>{t('repair.discard.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              setOpen(false);
              run('discard');
            }}
          >
            {t('repair.discard.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function actionLabel(action: Exclude<RepairAction, 'discard'>, t: TFunction): string {
  switch (action) {
    case 'apply-fix':
      return t('repair.action.applyFix');
    case 'open':
      return t('repair.action.open');
    case 'show':
      return t('repair.action.show');
    case 'restore':
      return t('repair.action.restore');
    case 'revalidate':
      return t('repair.action.revalidate');
  }
}

function cardText(feedback: CardFeedback | 'failed', t: TFunction): string {
  switch (feedback) {
    case 'noSource':
      return t('repair.card.noSource');
    case 'blocked':
      return t('repair.card.blocked');
    case 'stillInvalid':
      return t('repair.card.stillInvalid');
    case 'revealFailed':
      return t('repair.card.revealFailed');
    case 'notAllowed':
      return t('repair.card.notAllowed');
    case 'failed':
      return t('workspace.failed');
  }
}

function discardText(issue: RepairIssue, t: TFunction): string {
  if (issue.kind === 'conflict-copy') return t('repair.discard.conflictCopy');
  if (issue.kind === 'invalid-file' && issue.quarantinedTo !== null) {
    return t('repair.discard.quarantined');
  }
  return t('repair.discard.hidden');
}

type VariantRef = Extract<RepairIssue, { kind: 'missing-profile-item' }>['ref'];

/** The profile id a variant points to that no longer exists: the bullet's, else the item's. */
function missingId(ref: VariantRef): string {
  if ('id' in ref) return ref.id;
  return 'bulletId' in ref ? ref.bulletId : ref.itemId;
}

/** A field's problem by its Zod code; codes without their own text get the general one. */
function fieldProblem(code: string, t: TFunction): string {
  switch (code) {
    case 'invalid_type':
      return t('repair.field.invalidType');
    case 'invalid_format':
      return t('repair.field.invalidFormat');
    case 'invalid_value':
      return t('repair.field.invalidValue');
    case 'too_small':
    case 'too_big':
      return t('repair.field.outOfRange');
    case 'unrecognized_keys':
      return t('repair.field.unknownKeys');
    default:
      return t('repair.field.other');
  }
}

/** The issue's title, its detail lines and its suggested fix, in the person's words. */
function describe(
  issue: RepairIssue,
  t: TFunction,
): { title: string; details: string[]; fix: string | null } {
  switch (issue.kind) {
    case 'invalid-file': {
      const details =
        issue.error === 'parse'
          ? [
              issue.line === null
                ? t('repair.invalid.parse')
                : t('repair.invalid.parseLine', { line: issue.line }),
            ]
          : issue.fields.map(({ path, code }) => {
              const field = fieldPath(path);
              const problem = fieldProblem(code, t);
              return field === ''
                ? t('repair.invalid.wholeFile', { problem })
                : t('repair.invalid.field', { field, problem });
            });
      if (issue.quarantinedTo !== null) {
        details.push(t('repair.invalid.quarantined', { copy: issue.quarantinedTo }));
      }
      return {
        title:
          issue.quarantinedTo === null
            ? t('repair.invalid.title')
            : t('repair.invalid.titleSetAside'),
        details,
        fix: null,
      };
    }
    case 'missing-job':
      return {
        title: t('repair.missingJob.title'),
        details: [t('repair.missingJob.detail', { id: issue.jobId })],
        fix: t('repair.missingJob.fix'),
      };
    case 'missing-profile-item':
      return {
        title: t('repair.missingItem.title'),
        details: [t('repair.missingItem.detail', { id: missingId(issue.ref) })],
        fix: t('repair.missingItem.fix'),
      };
    case 'snapshot-file-missing':
      return {
        title: t('repair.snapshotMissing.title'),
        details: [t('repair.snapshotMissing.detail')],
        fix: null,
      };
    case 'snapshot-file-changed':
      return {
        title: t('repair.snapshotChanged.title'),
        details: [t('repair.snapshotChanged.detail')],
        fix: null,
      };
    case 'id-mismatch':
      return {
        title: t('repair.idMismatch.title'),
        details: [
          t('repair.idMismatch.detail', { fileId: issue.fileId, folderId: issue.folderId }),
        ],
        fix: t('repair.idMismatch.fix', { folderId: issue.folderId }),
      };
    case 'conflict-copy':
      return {
        title: t('repair.conflict.title'),
        details: [t('repair.conflict.detail', { original: issue.original })],
        fix: null,
      };
  }
}
