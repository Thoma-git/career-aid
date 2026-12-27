// The inputs of the criteria (IA #18, wireframe 02-onboarding-criteria), in the wizard's three
// groups, and the weights. Used by the wizard and by the page that shows all of them.
import type { MasterProfile } from '@career-aid/core';
import { DEFAULT_WEIGHTS, SOFT_DIMENSIONS } from '@career-aid/core/forms';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useController } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { RangeSlider } from '@/components/app/range-slider';
import { PRESSED_CLASS } from '@/components/app/theme-switch';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SENIORITIES, type Seniority, weightShares } from '@/lib/criteria-form';
import {
  BASES,
  DIMENSION_LABELS,
  PERIODS,
  REMOTE_LABELS,
  SENIORITY_LABELS,
} from '@/lib/criteria-text';
import type { Label } from '@/lib/nav';
import { number } from '@/lib/profile-form';
import { LANGUAGE_LEVELS } from '@/lib/profile-sections';

import { CheckRow, ChoiceField, TextField, useScope } from './fields';
import { UnconfirmedBadge } from './unconfirmed-badge';

const PAIR = 'grid grid-cols-2 items-start gap-4 max-[700px]:grid-cols-1';
const LEGEND = 'mb-2 text-sm leading-snug font-medium';

export function RoleFields() {
  const { t } = useTranslation();
  const { control, commit, readOnly } = useScope();
  const { field } = useController({ name: 'seniority', control });
  const chosen = field.value as Seniority[];
  const list = t('profile.field.commaHint');
  return (
    <>
      <TextField
        name="roles"
        label={t('criteria.field.roles')}
        description={t('criteria.field.rolesHint')}
      />
      <fieldset>
        <legend className={LEGEND}>{t('criteria.field.seniority')}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {SENIORITIES.map((level) => (
            <CheckRow
              key={level}
              label={SENIORITY_LABELS[level](t)}
              checked={chosen.includes(level)}
              disabled={readOnly}
              onChange={(on) => {
                field.onChange(
                  SENIORITIES.filter((each) => (each === level ? on : chosen.includes(each))),
                );
                commit('seniority');
              }}
            />
          ))}
        </div>
      </fieldset>
      <div className={PAIR}>
        <TextField name="keywords" label={t('criteria.field.keywords')} description={list} />
        <TextField
          name="excludeKeywords"
          label={t('criteria.field.excludeKeywords')}
          description={t('criteria.field.excludeKeywordsHint')}
        />
      </div>
    </>
  );
}

const asNumber = (typed: string, unset: number, max: number): number => {
  const value = number.read(typed);
  return typeof value === 'number' ? Math.min(max, Math.max(0, value)) : unset;
};

type Workload = Record<'minPercent' | 'maxPercent' | 'strongFitMaxPercent', string>;

/** The range and its ceiling for a strong fit (decision 0015) are saved together, on leaving them. */
function WorkloadField() {
  const { t } = useTranslation();
  const { control, errors, commit, readOnly } = useScope();
  const { field } = useController({ name: 'workload', control });
  const id = useId();
  const form = field.value as Workload;
  // Stays open while its number is being retyped.
  const [opened, setOpened] = useState(false);
  const exception = opened || form.strongFitMaxPercent !== '';
  const set = (change: Partial<Workload>) => {
    field.onChange({ ...form, ...change });
  };
  const problem = (
    ['workload.minPercent', 'workload.maxPercent', 'workload.strongFitMaxPercent'] as const
  ).some((name) => errors[name])
    ? t('criteria.field.workloadFormat')
    : errors['workload'] && t('criteria.field.workloadOrder');
  const input = (name: keyof Workload, label: string) => (
    <Input
      aria-label={label}
      aria-invalid={errors[`workload.${name}`] !== undefined || errors['workload'] !== undefined}
      aria-describedby={problem ? `${id}-problem` : undefined}
      inputMode="decimal"
      className="w-20"
      readOnly={readOnly}
      value={form[name]}
      onChange={(event) => {
        set({ [name]: event.target.value });
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) commit('workload');
      }}
    />
  );
  const from = t('criteria.field.workloadMin');
  const to = t('criteria.field.workloadMax');
  const low = asNumber(form.minPercent, 0, 100);
  const high = asNumber(form.maxPercent, 100, 100);
  return (
    <fieldset
      className="flex flex-col gap-2"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) commit('workload');
      }}
    >
      <legend className={LEGEND}>{t('criteria.field.workload')}</legend>
      <div className="flex items-center gap-2">
        {input('minPercent', from)}
        <span aria-hidden>–</span>
        {input('maxPercent', to)}
        <span aria-hidden>%</span>
      </div>
      <RangeSlider
        values={[Math.min(low, high), Math.max(low, high)]}
        labels={[from, to]}
        unset={form.minPercent.trim() === '' && form.maxPercent.trim() === ''}
        valueText={(value) => t('criteria.value.percent', { value })}
        max={100}
        step={10}
        disabled={readOnly}
        onChange={([min = 0, max = 100]) => {
          set({ minPercent: String(min), maxPercent: String(max) });
        }}
        onCommit={() => {
          commit('workload');
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <CheckRow
          label={t('criteria.field.strongFit')}
          checked={exception}
          disabled={readOnly || (!exception && form.maxPercent.trim() === '')}
          onChange={(on) => {
            setOpened(on);
            set({ strongFitMaxPercent: on ? String(Math.min(100, high + 20)) : '' });
            commit('workload');
          }}
        />
        {exception && (
          <span className="flex items-center gap-2">
            {input('strongFitMaxPercent', t('criteria.field.strongFitMax'))}
            <span aria-hidden>%</span>
          </span>
        )}
      </div>
      {problem && <FieldError id={`${id}-problem`}>{problem}</FieldError>}
    </fieldset>
  );
}

const MAX_COMMUTE = 180;

function CommuteField() {
  const { t } = useTranslation();
  const { control, commit, readOnly } = useScope();
  const name = 'location.maxCommuteMinutes';
  const { field } = useController({ name, control });
  const typed = field.value as string;
  return (
    <div className="flex flex-col gap-1">
      <TextField
        name={name}
        label={t('criteria.field.commute')}
        expected="number"
        problemHint={t('criteria.field.commuteFormat')}
      />
      <RangeSlider
        values={[asNumber(typed, MAX_COMMUTE, MAX_COMMUTE)]}
        labels={[t('criteria.field.commute')]}
        unset={typed.trim() === ''}
        valueText={(value) =>
          typed.trim() === '' ? t('criteria.value.notSet') : t('criteria.value.minutes', { value })
        }
        max={MAX_COMMUTE}
        step={5}
        disabled={readOnly}
        onChange={([minutes = MAX_COMMUTE]) => {
          field.onChange(String(minutes));
        }}
        onCommit={() => {
          commit(name);
        }}
      />
    </div>
  );
}

function RemoteField() {
  const { t } = useTranslation();
  const { control, commit, readOnly } = useScope();
  const { field } = useController({ name: 'location.remote', control });
  const id = useId();
  return (
    <Field>
      <span id={id} className="text-sm leading-snug font-medium">
        {t('criteria.field.remote')}
      </span>
      <ToggleGroup
        aria-labelledby={id}
        variant="outline"
        className="flex-wrap"
        disabled={readOnly}
        value={[field.value]}
        onValueChange={(values: unknown[]) => {
          // Pressing the chosen one again would leave none.
          if (values[0] === undefined) return;
          field.onChange(values[0]);
          commit('location.remote');
        }}
      >
        {Object.entries(REMOTE_LABELS).map(([value, label]) => (
          <ToggleGroupItem key={value} value={value} className={PRESSED_CLASS}>
            {label(t)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Field>
  );
}

type Languages = MasterProfile['languages'];

/** The languages live in the master profile, with their levels; the criteria only show them. */
function SpokenLanguages({ languages }: { languages: Languages }) {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm leading-snug font-medium">{t('criteria.field.languages')}</h3>
      {languages.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {languages.map(({ id, language, level, provenance }) => (
            <li
              key={id}
              className="flex items-center gap-2 rounded-md border border-border px-2 py-0.5"
            >
              {t('criteria.value.language', { language, level: LANGUAGE_LEVELS[level](t) })}
              {!provenance.verified && <UnconfirmedBadge />}
            </li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground">
        {languages.length > 0
          ? t('criteria.field.languagesHint')
          : t('criteria.field.languagesNone')}{' '}
        <Link
          to="/profile/$section"
          params={{ section: 'languages' }}
          className="rounded-sm text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t('criteria.field.languagesEdit')}
        </Link>
      </p>
    </section>
  );
}

export function PlaceFields({ languages }: { languages: Languages }) {
  const { t } = useTranslation();
  return (
    <>
      <div className={PAIR}>
        <WorkloadField />
        <TextField
          name="earliestStart"
          label={t('criteria.field.start')}
          description={t('criteria.field.startHint')}
          expected="date"
          problemHint={t('criteria.field.startFormat')}
        />
      </div>
      <div className={PAIR}>
        <TextField
          name="location.origin"
          label={t('criteria.field.origin')}
          description={t('criteria.field.originHint')}
        />
        <CommuteField />
      </div>
      <RemoteField />
      <SpokenLanguages languages={languages} />
    </>
  );
}

export function PayFields() {
  const { t } = useTranslation();
  const options = (labels: Record<string, Label>) =>
    Object.entries(labels).map(([value, label]) => ({ value, label: label(t) }));
  return (
    <>
      <fieldset>
        <legend className={LEGEND}>{t('criteria.field.salary')}</legend>
        <div className={PAIR}>
          <TextField
            name="salary.minimum"
            label={t('criteria.field.minimum')}
            description={t('criteria.field.minimumHint')}
            expected="number"
            problemHint={t('criteria.field.minimumFormat')}
          />
          <TextField
            name="salary.currency"
            label={t('criteria.field.currency')}
            problemHint={t('criteria.field.currencyFormat')}
          />
          <ChoiceField
            name="salary.period"
            label={t('criteria.field.period')}
            options={options(PERIODS)}
            required="preset"
          />
          <ChoiceField
            name="salary.basis"
            label={t('criteria.field.basis')}
            options={options(BASES)}
            required="preset"
          />
        </div>
      </fieldset>
      <div className={PAIR}>
        <TextField
          name="industries.prefer"
          label={t('criteria.field.preferIndustries')}
          description={t('profile.field.commaHint')}
        />
        <TextField
          name="industries.avoid"
          label={t('criteria.field.avoidIndustries')}
          description={t('criteria.field.avoidHint')}
        />
        <TextField
          name="companies.prefer"
          label={t('criteria.field.preferCompanies')}
          description={t('profile.field.commaHint')}
        />
        <TextField
          name="companies.avoid"
          label={t('criteria.field.avoidCompanies')}
          description={t('criteria.field.avoidHint')}
        />
      </div>
      <TextField
        name="freeText"
        label={t('criteria.field.freeText')}
        description={t('criteria.field.freeTextHint')}
        multiline
      />
    </>
  );
}

/** How much each part of the fit counts (spec §8); the page has them, the wizard doesn't ask. */
export function WeightFields() {
  const { t } = useTranslation();
  const { control, errors, commit, readOnly } = useScope();
  const { field } = useController({ name: 'weights', control });
  const id = useId();
  const form = field.value as Record<string, string>;
  const shares = weightShares(form);
  const isDefault = SOFT_DIMENSIONS.every((name) => form[name] === String(DEFAULT_WEIGHTS[name]));
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">{t('criteria.weights.hint')}</p>
      {SOFT_DIMENSIONS.map((name) => {
        const problem = errors[`weights.${name}`];
        const inputId = `${id}-${name}`;
        return (
          <Field key={name} data-invalid={problem !== undefined}>
            <div className="grid grid-cols-[minmax(0,1fr)_5rem_3.5rem] items-center gap-3">
              <div>
                <FieldLabel htmlFor={inputId}>{DIMENSION_LABELS[name].label(t)}</FieldLabel>
                <FieldDescription id={`${inputId}-hint`} className="text-caption">
                  {DIMENSION_LABELS[name].hint(t)}
                </FieldDescription>
              </div>
              <Input
                id={inputId}
                inputMode="decimal"
                readOnly={readOnly}
                aria-invalid={problem !== undefined}
                aria-describedby={problem ? `${inputId}-problem` : `${inputId}-hint`}
                value={form[name]}
                onChange={(event) => {
                  field.onChange({ ...form, [name]: event.target.value });
                }}
                onBlur={() => {
                  commit('weights');
                }}
              />
              <span className="text-right text-muted-foreground tabular-nums">
                {t('criteria.value.percent', { value: shares[name] })}
              </span>
            </div>
            {problem && (
              <FieldError id={`${inputId}-problem`}>{t('criteria.weights.format')}</FieldError>
            )}
          </Field>
        );
      })}
      {errors['weights'] && <FieldError>{t('criteria.weights.allZero')}</FieldError>}
      {!readOnly && (
        <Button
          variant="outline"
          className="self-start"
          disabled={isDefault}
          focusableWhenDisabled
          onClick={() => {
            field.onChange(
              Object.fromEntries(
                SOFT_DIMENSIONS.map((name) => [name, String(DEFAULT_WEIGHTS[name])]),
              ),
            );
            commit('weights');
          }}
        >
          {t('criteria.weights.reset')}
        </Button>
      )}
    </div>
  );
}
