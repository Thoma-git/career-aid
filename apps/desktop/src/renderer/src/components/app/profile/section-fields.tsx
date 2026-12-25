// The inputs of each section, in the order a person thinks of them; what they store is defined by
// the section's form kind (lib/profile-form.ts).
import type { MasterProfile, ProfileSection } from '@career-aid/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import type { Label } from '@/lib/nav';
import { LANGUAGE_LEVELS, SKILL_CATEGORIES, SKILL_LEVELS } from '@/lib/profile-sections';

import { BilingualField, ChoiceField, FlagField, TagsField, TextField } from './fields';

const PAIR = 'grid grid-cols-2 items-start gap-4';

type EmploymentType = NonNullable<MasterProfile['experience'][number]['employmentType']>;
const EMPLOYMENT: Record<EmploymentType, Label> = {
  'full-time': (t) => t('profile.employment.fullTime'),
  'part-time': (t) => t('profile.employment.partTime'),
  internship: (t) => t('profile.employment.internship'),
  'working-student': (t) => t('profile.employment.workingStudent'),
  freelance: (t) => t('profile.employment.freelance'),
  'teaching-assistant': (t) => t('profile.employment.teachingAssistant'),
  other: (t) => t('profile.employment.other'),
};

const LINK_KINDS: Record<MasterProfile['links'][number]['kind'], Label> = {
  github: () => 'GitHub',
  linkedin: () => 'LinkedIn',
  portfolio: (t) => t('profile.linkKind.portfolio'),
  website: (t) => t('profile.linkKind.website'),
  other: (t) => t('profile.linkKind.other'),
};

const SHARE_MODES: Record<MasterProfile['references'][number]['shareMode'], Label> = {
  'on-request': (t) => t('profile.shareMode.onRequest'),
  'may-list': (t) => t('profile.shareMode.mayList'),
};

const optionsOf = (labels: Record<string, Label>, t: TFunction) =>
  Object.entries(labels).map(([value, label]) => ({ value, label: label(t) }));

function PeriodFields({ endHint, required = false }: { endHint: string; required?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={PAIR}>
      <TextField
        name="start"
        label={t('profile.field.start')}
        description={t('profile.field.dateHint')}
        expected="date"
        required={required}
      />
      <TextField name="end" label={t('profile.field.end')} description={endHint} expected="date" />
    </div>
  );
}

function DateField({ label }: { label: string }) {
  const { t } = useTranslation();
  return (
    <TextField
      name="date"
      label={label}
      description={t('profile.field.dateHint')}
      expected="date"
    />
  );
}

function ContactFields() {
  const { t } = useTranslation();
  return (
    <div className={PAIR}>
      <TextField name="email" label={t('profile.field.email')} expected="email" />
      <TextField name="phone" label={t('profile.field.phone')} />
    </div>
  );
}

/** The person's own details (the Personal page). */
export function PersonFields() {
  const { t } = useTranslation();
  return (
    <>
      <div className={PAIR}>
        <TextField name="firstName" label={t('profile.field.firstName')} required />
        <TextField name="lastName" label={t('profile.field.lastName')} required />
      </div>
      <ContactFields />
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-semibold">{t('profile.field.address')}</legend>
        <TextField name="address.street" label={t('profile.field.street')} />
        <div className={PAIR}>
          <TextField name="address.postalCode" label={t('profile.field.postalCode')} />
          <TextField name="address.city" label={t('profile.field.city')} />
        </div>
        <TextField name="address.country" label={t('profile.field.country')} />
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 font-semibold">{t('profile.personal.optional')}</legend>
        <p className="text-caption text-muted-foreground">{t('profile.personal.optionalHint')}</p>
        <div className={PAIR}>
          <TextField
            name="birthDate"
            label={t('profile.field.birthDate')}
            description={t('profile.field.birthDateHint')}
            expected="birthDate"
          />
          <TextField name="nationality" label={t('profile.field.nationality')} />
        </div>
        <TextField name="workPermit" label={t('profile.field.workPermit')} />
      </fieldset>
    </>
  );
}

export function SectionFields({ section }: { section: ProfileSection }) {
  const { t } = useTranslation();
  switch (section) {
    case 'headlines':
    case 'summaries':
      return (
        <>
          <BilingualField
            name="text"
            label={t('profile.bullets.text')}
            required
            multiline={section === 'summaries'}
          />
          <TagsField />
        </>
      );
    case 'experience':
      return (
        <>
          <TextField name="organisation" label={t('profile.field.organisation')} required />
          <BilingualField name="role" label={t('profile.field.jobTitle')} required />
          <PeriodFields endHint={t('profile.field.endHint')} required />
          <div className={PAIR}>
            <ChoiceField
              name="employmentType"
              label={t('profile.field.employmentType')}
              options={optionsOf(EMPLOYMENT, t)}
            />
            <TextField
              name="workloadPercent"
              label={t('profile.field.workload')}
              expected="percent"
            />
          </div>
          <TextField name="location" label={t('profile.field.location')} />
          <BilingualField name="description" label={t('profile.field.description')} multiline />
          <TagsField />
        </>
      );
    case 'volunteering':
      return (
        <>
          <TextField name="organisation" label={t('profile.field.club')} required />
          <BilingualField name="role" label={t('profile.field.projectRole')} required />
          <PeriodFields endHint={t('profile.field.projectEndHint')} required />
          <TextField name="location" label={t('profile.field.location')} />
          <BilingualField name="description" label={t('profile.field.description')} multiline />
          <TagsField />
        </>
      );
    case 'education':
      return (
        <>
          <TextField name="institution" label={t('profile.field.institution')} required />
          <BilingualField name="degree" label={t('profile.field.degree')} required />
          <BilingualField name="field" label={t('profile.field.fieldOfStudy')} required />
          <PeriodFields endHint={t('profile.field.studyEndHint')} required />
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
          <TagsField />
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
          <PeriodFields endHint={t('profile.field.projectEndHint')} />
          <div className={PAIR}>
            <TextField name="url" label={t('profile.field.url')} expected="url" />
            <TextField name="repoUrl" label={t('profile.field.repoUrl')} expected="url" />
          </div>
          <TextField
            name="tech"
            label={t('profile.field.tech')}
            description={t('profile.field.commaHint')}
          />
          <TagsField />
          <FlagField name="isWorkSample" label={t('profile.field.workSample')} />
        </>
      );
    case 'skills':
      return (
        <>
          <TextField name="name" label={t('profile.field.name')} required />
          <ChoiceField
            name="category"
            label={t('profile.field.category')}
            options={optionsOf(SKILL_CATEGORIES, t)}
            required
          />
          <div className={PAIR}>
            <ChoiceField
              name="level"
              label={t('profile.field.skillLevel')}
              options={optionsOf(SKILL_LEVELS, t)}
            />
            <TextField name="years" label={t('profile.field.years')} expected="number" />
          </div>
          <TagsField />
        </>
      );
    case 'languages':
      return (
        <div className={PAIR}>
          <TextField name="language" label={t('profile.field.language')} required />
          <ChoiceField
            name="level"
            label={t('profile.field.languageLevel')}
            options={optionsOf(LANGUAGE_LEVELS, t)}
            required
          />
        </div>
      );
    case 'certificates':
      return (
        <>
          <BilingualField name="name" label={t('profile.field.name')} required />
          <div className={PAIR}>
            <TextField name="issuer" label={t('profile.field.issuer')} />
            <DateField label={t('profile.field.date')} />
          </div>
          <TagsField />
        </>
      );
    case 'awards':
      return (
        <>
          <BilingualField name="name" label={t('profile.field.name')} required />
          <div className={PAIR}>
            <TextField name="issuer" label={t('profile.field.issuer')} />
            <DateField label={t('profile.field.date')} />
          </div>
          <BilingualField name="description" label={t('profile.field.description')} multiline />
        </>
      );
    case 'publications':
      return (
        <>
          <TextField name="title" label={t('profile.field.publicationTitle')} required />
          <div className={PAIR}>
            <TextField name="venue" label={t('profile.field.venue')} />
            <DateField label={t('profile.field.published')} />
          </div>
          <TextField name="url" label={t('profile.field.link')} expected="url" />
        </>
      );
    case 'references':
      return (
        <>
          <TextField name="name" label={t('profile.field.name')} required />
          <div className={PAIR}>
            <TextField name="role" label={t('profile.field.position')} />
            <TextField name="organisation" label={t('profile.field.club')} />
          </div>
          <BilingualField name="relation" label={t('profile.field.relation')} required />
          <ContactFields />
          <ChoiceField
            name="shareMode"
            label={t('profile.field.shareMode')}
            options={optionsOf(SHARE_MODES, t)}
            required
          />
        </>
      );
    case 'interests':
      return <BilingualField name="text" label={t('profile.field.interest')} required />;
    case 'links':
      return (
        <>
          <BilingualField name="label" label={t('profile.field.linkLabel')} required />
          <TextField name="url" label={t('profile.field.webAddress')} expected="url" required />
          <ChoiceField
            name="kind"
            label={t('profile.field.employmentType')}
            options={optionsOf(LINK_KINDS, t)}
            required
          />
        </>
      );
  }
}
