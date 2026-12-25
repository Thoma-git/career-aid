// One item of a section, on the right of its list (wireframe 17): its status, where it may appear,
// its fields, and the lists inside it. It saves as the person goes.
import type { ProfileEdit, ProfileSection } from '@career-aid/core';
import { CheckIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { getLanguage } from '@/lib/language';
import type { Label } from '@/lib/nav';
import { entryEdit, type ProfileItem, skillsProvenBy } from '@/lib/profile';
import { type ItemHint, itemHints } from '@/lib/profile-hints';
import { sectionDef } from '@/lib/profile-sections';
import { cn } from 'cn';

import { DeleteButton } from './delete-button';
import { useEditor } from './editor-context';
import { FormScopeProvider, VisibilityField } from './fields';
import { HintLine } from './hint-line';
import { NestedList } from './nested-list';
import { SectionFields } from './section-fields';
import { SkillEvidence } from './skill-evidence';
import { UnconfirmedBadge } from './unconfirmed-badge';
import { useAutosaveForm } from './use-autosave-form';

const HINTS: Record<ItemHint, Label> = {
  'no-date': (t) => t('profile.hint.noDate'),
  'no-link': (t) => t('profile.hint.noLink'),
};

type PlacedSection = Extract<ProfileEdit, { op: 'set-visibility' }>['section'];
const BULLET_SECTIONS = new Set<ProfileSection>([
  'experience',
  'volunteering',
  'education',
  'projects',
]);

export function ItemDetail({
  section,
  item,
  onCreated,
  onDuplicated,
  onDeleted,
}: {
  section: ProfileSection;
  /** Undefined for a new item, until its first save. */
  item: ProfileItem | undefined;
  onCreated: (id: string) => void;
  onDuplicated: (id: string) => void;
  /** Runs before the page shows the profile without the item. */
  onDeleted: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { profile, readOnly, run, mayLeave } = useEditor();
  const { kind, title: titleOf, newTitle } = sectionDef(section);
  const { control, errors, commit, settle, abandon } = useAutosaveForm({
    kind,
    target: { section },
    item,
    onCreated,
  });
  const title = item ? titleOf(item, getLanguage()) : newTitle(t);

  /** Every section with a visibility has it in its form. */
  const hasPlaces = 'visibility' in kind.empty();
  const holdsBullets = BULLET_SECTIONS.has(section);
  const newHint =
    section === 'skills'
      ? t('profile.new.skillHint')
      : holdsBullets
        ? t('profile.new.bulletHint')
        : t('profile.new.hint');

  const root = useRef<HTMLElement>(null);
  const isNew = useRef(!item);
  useEffect(() => {
    // Another item or section: start at its top, wherever the last one was scrolled to.
    if ((root.current?.getBoundingClientRect().top ?? 0) < 0) root.current?.scrollIntoView();
    if (isNew.current)
      root.current?.querySelector<HTMLElement>('input:not([type=checkbox]), textarea')?.focus();
  }, []);

  const confirm = async (id: string) => {
    if (!(await settle())) return;
    await run({ edit: () => ({ op: 'set-verified', section, id, verified: true }) });
  };
  const duplicate = async (id: string) => {
    // The page moves on to the copy, away from every open form.
    if (!(await mayLeave())) return;
    let copy: string | undefined;
    const done = await run({
      edit: () => entryEdit({ section }, { op: 'duplicate', id }),
      onSaved: ([change]) => {
        copy = change?.itemId;
      },
    });
    if (done && copy) onDuplicated(copy);
  };

  return (
    <article
      ref={root}
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col gap-5 rounded-lg border border-border bg-card p-5',
        item && !item.provenance.verified && 'border-dashed border-input',
      )}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-[1_1_15rem] text-section-title break-words">{title}</h2>
          {item && !item.provenance.verified && (
            <>
              <UnconfirmedBadge />
              {!readOnly && (
                <Button size="sm" onClick={() => void confirm(item.id)}>
                  <CheckIcon aria-hidden />
                  {t('profile.action.confirm')}
                </Button>
              )}
            </>
          )}
        </div>
        {item && !item.provenance.verified && (
          <p className="text-caption text-muted-foreground">{t('profile.unconfirmed.hint')}</p>
        )}
        {!item && <p className="text-muted-foreground">{newHint}</p>}
        {item &&
          itemHints(section, item).map((hint) => <HintLine key={hint}>{HINTS[hint](t)}</HintLine>)}
      </div>

      <FormScopeProvider value={{ control, errors, commit, readOnly }}>
        {hasPlaces && (
          <VisibilityField
            onSet={(visibility) => {
              // A new item has nothing stored yet: its first save takes the choice along.
              if (!item) commit('visibility');
              else
                void run({
                  edit: () => ({
                    op: 'set-visibility',
                    section: section as PlacedSection,
                    id: item.id,
                    visibility,
                  }),
                });
            }}
          />
        )}
        <SectionFields section={section} />
      </FormScopeProvider>

      {item && 'courses' in item && (
        <NestedList section={section} itemId={item.id} list="courses" entries={item.courses} />
      )}
      {item && 'evidence' in item && <SkillEvidence skill={item} />}
      {item && 'bullets' in item && (
        <NestedList section={section} itemId={item.id} list="bullets" entries={item.bullets} />
      )}

      {item && !readOnly && (
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button size="sm" variant="outline" onClick={() => void duplicate(item.id)}>
            {t('profile.action.duplicate')}
          </Button>
          <DeleteButton
            name={title}
            skills={skillsProvenBy(profile, item.id)}
            onDelete={() => {
              void run({
                edit: () => entryEdit({ section }, { op: 'delete', id: item.id }),
                onSaved: () => {
                  abandon();
                  onDeleted(item.id);
                },
              });
            }}
          />
        </div>
      )}
    </article>
  );
}
