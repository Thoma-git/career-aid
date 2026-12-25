// One item of a section, on the right of its list (wireframe 17): its status, where it may appear,
// its fields, and the lists inside it. It saves as the person goes.
import type { MasterProfile } from '@career-aid/core';
import { CheckIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { getLanguage } from '@/lib/language';
import {
  type EditorItem,
  type EditorSection,
  entryEdit,
  entryTitle,
  SECTION_KINDS,
  skillsProvenBy,
} from '@/lib/profile';

import { DeleteButton } from './delete-button';
import { useEditor } from './editor-context';
import {
  BilingualField,
  ChoiceField,
  FlagField,
  FormScopeProvider,
  TextField,
  VisibilityField,
} from './fields';
import { NestedList } from './nested-list';
import { UnconfirmedBadge } from './unconfirmed-badge';
import { useAutosaveForm } from './use-autosave-form';

const NEW_TITLE: Record<EditorSection, (t: TFunction) => string> = {
  experience: (t) => t('profile.new.experience'),
  education: (t) => t('profile.new.education'),
  projects: (t) => t('profile.new.projects'),
};

type EmploymentType = NonNullable<MasterProfile['experience'][number]['employmentType']>;
const EMPLOYMENT: Record<EmploymentType, (t: TFunction) => string> = {
  'full-time': (t) => t('profile.employment.fullTime'),
  'part-time': (t) => t('profile.employment.partTime'),
  internship: (t) => t('profile.employment.internship'),
  'working-student': (t) => t('profile.employment.workingStudent'),
  freelance: (t) => t('profile.employment.freelance'),
  'teaching-assistant': (t) => t('profile.employment.teachingAssistant'),
  other: (t) => t('profile.employment.other'),
};

export function ItemDetail({
  section,
  item,
  onCreated,
  onDuplicated,
  onDeleted,
}: {
  section: EditorSection;
  /** Undefined for a new item, until its first save. */
  item: EditorItem | undefined;
  onCreated: (id: string) => void;
  onDuplicated: (id: string) => void;
  /** Runs before the page shows the profile without the item. */
  onDeleted: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { profile, readOnly, run, mayLeave } = useEditor();
  const { control, errors, commit, settle, abandon } = useAutosaveForm({
    kind: SECTION_KINDS[section],
    target: { section },
    item,
    onCreated,
  });
  const title = item ? entryTitle(item, getLanguage()) : NEW_TITLE[section](t);

  const root = useRef<HTMLElement>(null);
  const isNew = useRef(!item);
  useEffect(() => {
    // Another item or section: start at its top, wherever the last one was scrolled to.
    if ((root.current?.getBoundingClientRect().top ?? 0) < 0) root.current?.scrollIntoView();
    if (isNew.current)
      root.current?.querySelector<HTMLElement>('input:not([type=checkbox])')?.focus();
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
      className="flex min-w-0 flex-col gap-5 rounded-lg border border-border bg-card p-5"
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
        {!item && <p className="text-muted-foreground">{t('profile.new.hint')}</p>}
      </div>

      <FormScopeProvider value={{ control, errors, commit, readOnly }}>
        <VisibilityField
          onSet={(visibility) => {
            // A new item has nothing stored yet: its first save takes the choice along.
            if (!item) commit('visibility');
            else
              void run({
                edit: () => ({ op: 'set-visibility', section, id: item.id, visibility }),
              });
          }}
        />
        <SectionFields section={section} />
      </FormScopeProvider>

      {item && 'courses' in item && (
        <NestedList section={section} itemId={item.id} list="courses" entries={item.courses} />
      )}
      {item && (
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

const PAIR = 'grid grid-cols-2 items-start gap-4';

function SectionFields({ section }: { section: EditorSection }) {
  const { t } = useTranslation();
  const tags = (
    <TextField
      name="tags"
      label={t('profile.field.tags')}
      description={t('profile.field.commaHint')}
      expected="tags"
    />
  );
  switch (section) {
    case 'experience':
      return (
        <>
          <TextField name="organisation" label={t('profile.field.organisation')} required />
          <BilingualField name="role" label={t('profile.field.jobTitle')} required />
          <div className={PAIR}>
            <TextField
              name="start"
              label={t('profile.field.start')}
              description={t('profile.field.dateHint')}
              expected="date"
              required
            />
            <TextField
              name="end"
              label={t('profile.field.end')}
              description={t('profile.field.endHint')}
              expected="date"
            />
          </div>
          <div className={PAIR}>
            <ChoiceField
              name="employmentType"
              label={t('profile.field.employmentType')}
              options={Object.entries(EMPLOYMENT).map(([value, label]) => ({
                value,
                label: label(t),
              }))}
            />
            <TextField
              name="workloadPercent"
              label={t('profile.field.workload')}
              expected="percent"
            />
          </div>
          <TextField name="location" label={t('profile.field.location')} />
          <BilingualField name="description" label={t('profile.field.description')} multiline />
          {tags}
        </>
      );
    case 'education':
      return (
        <>
          <TextField name="institution" label={t('profile.field.institution')} required />
          <BilingualField name="degree" label={t('profile.field.degree')} required />
          <BilingualField name="field" label={t('profile.field.fieldOfStudy')} required />
          <div className={PAIR}>
            <TextField
              name="start"
              label={t('profile.field.start')}
              description={t('profile.field.dateHint')}
              expected="date"
              required
            />
            <TextField
              name="end"
              label={t('profile.field.end')}
              description={t('profile.field.studyEndHint')}
              expected="date"
            />
          </div>
          <div className={PAIR}>
            <TextField name="expectedEnd" label={t('profile.field.expectedEnd')} expected="date" />
            <TextField
              name="grade"
              label={t('profile.field.grade')}
              description={t('profile.field.gradeHint')}
            />
          </div>
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 font-semibold">{t('profile.field.thesis')}</legend>
            <BilingualField name="thesis.title" label={t('profile.field.thesisTitle')} />
            <div className={PAIR}>
              <TextField name="thesis.grade" label={t('profile.field.thesisGrade')} />
              <TextField name="thesis.url" label={t('profile.field.thesisUrl')} expected="url" />
            </div>
          </fieldset>
          {tags}
        </>
      );
    case 'projects':
      return (
        <>
          <TextField name="name" label={t('profile.field.name')} required />
          <BilingualField
            name="description"
            label={t('profile.field.description')}
            required
            multiline
          />
          <BilingualField name="role" label={t('profile.field.projectRole')} />
          <div className={PAIR}>
            <TextField
              name="start"
              label={t('profile.field.start')}
              description={t('profile.field.dateHint')}
              expected="date"
            />
            <TextField
              name="end"
              label={t('profile.field.end')}
              description={t('profile.field.projectEndHint')}
              expected="date"
            />
          </div>
          <div className={PAIR}>
            <TextField name="url" label={t('profile.field.url')} expected="url" />
            <TextField name="repoUrl" label={t('profile.field.repoUrl')} expected="url" />
          </div>
          <TextField
            name="tech"
            label={t('profile.field.tech')}
            description={t('profile.field.commaHint')}
          />
          {tags}
          <FlagField name="isWorkSample" label={t('profile.field.workSample')} />
        </>
      );
  }
}
