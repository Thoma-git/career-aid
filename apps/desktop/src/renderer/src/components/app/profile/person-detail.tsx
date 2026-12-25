// The Personal page (IA #17): the person's contact details. One form without a list; it is always
// stored, so there is nothing to add, copy, delete or confirm.
import { useTranslation } from 'react-i18next';

import { personKind } from '@/lib/profile-form';

import { useEditor } from './editor-context';
import { FormScopeProvider } from './fields';
import { PersonFields } from './section-fields';
import { useAutosaveForm } from './use-autosave-form';

const TARGET = { section: 'person' } as const;

export function PersonDetail() {
  const { t } = useTranslation();
  const { profile, readOnly } = useEditor();
  const { control, errors, commit } = useAutosaveForm({
    kind: personKind,
    target: TARGET,
    item: profile.person,
  });
  const title = t('profile.section.personal');
  return (
    <article
      aria-label={title}
      className="flex max-w-2xl min-w-0 flex-col gap-5 rounded-lg border border-border bg-card p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-section-title">{title}</h2>
        <p className="text-muted-foreground">{t('profile.personal.description')}</p>
      </div>
      <FormScopeProvider value={{ control, errors, commit, readOnly }}>
        <PersonFields />
      </FormScopeProvider>
    </article>
  );
}
