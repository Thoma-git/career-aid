// The profile editor's inputs (components.md: field, BilingualField): each saves its form when the
// person leaves it, and shows under itself what keeps it from being saved.
import type { Lang, Visibility } from '@career-aid/core';
import { LANGS } from '@career-aid/core/forms';
import { createContext, use, useId, useRef, useState } from 'react';
import { type Control, useController } from 'react-hook-form';
import { flushSync } from 'react-dom';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { getLanguage, LANGUAGE_NAMES } from '@/lib/language';
import type { FieldProblem } from '@/lib/profile-form';
import { IS_MAC } from '@/lib/shortcuts';

import { useEditor } from './editor-context';

export interface FormScopeValue {
  control: Control;
  errors: Record<string, FieldProblem>;
  /** The person left the field, or chose a value in it. */
  commit: (name: string) => void;
  readOnly: boolean;
}
const FormScope = createContext<FormScopeValue | null>(null);
export const FormScopeProvider = FormScope.Provider;

export function useScope(): FormScopeValue {
  const scope = use(FormScope);
  if (!scope) throw new Error('A profile field needs a FormScopeProvider');
  return scope;
}

/** What a field expects, by what it holds; shown when its text doesn't fit. */
type Expected = 'text' | 'date' | 'birthDate' | 'percent' | 'number' | 'url' | 'email' | 'tags';

function problemText(problem: FieldProblem, expected: Expected, t: TFunction): string {
  if (problem === 'required' && expected !== 'date') return t('profile.field.required');
  switch (expected) {
    case 'date':
      return t('profile.field.dateFormat');
    case 'birthDate':
      return t('profile.field.birthDateFormat');
    case 'percent':
      return t('profile.field.percentFormat');
    case 'number':
      return t('profile.field.numberFormat');
    case 'url':
      return t('profile.field.urlFormat');
    case 'email':
      return t('profile.field.emailFormat');
    case 'tags':
      return t('profile.field.tagsFormat');
    case 'text':
      return t('profile.field.textFormat');
  }
}

function LabelText({ label, required }: { label: string; required?: boolean | undefined }) {
  const { t } = useTranslation();
  return (
    <span>
      {label}
      {required && (
        <span className="font-normal text-muted-foreground"> {t('profile.field.isRequired')}</span>
      )}
    </span>
  );
}

interface TextProps {
  name: string;
  label: string;
  required?: boolean;
  expected?: Expected;
  description?: string;
  /** Says what to enter when the text doesn't fit, in place of the text for `expected`. */
  problemHint?: string;
  multiline?: boolean;
}

/** The element of a text field, with what single-language and bilingual fields share. */
function TextControl({
  name,
  commitName = name,
  multiline = false,
  ...props
}: {
  name: string;
  /** The field a problem is reported for, when `name` is one language of it. */
  commitName?: string;
  multiline?: boolean | undefined;
} & Pick<
  React.ComponentProps<'input'>,
  'id' | 'lang' | 'aria-label' | 'aria-describedby' | 'aria-invalid' | 'aria-required' | 'inputMode'
>) {
  const { control, commit, readOnly } = useScope();
  const { field } = useController({ name, control });
  const shared = {
    ...props,
    name,
    value: field.value as string,
    readOnly,
    onChange: field.onChange,
    onBlur: () => {
      commit(commitName);
    },
  };
  return multiline ? (
    <Textarea {...shared} />
  ) : (
    <Input
      {...shared}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) commit(commitName);
      }}
    />
  );
}

export function TextField({
  name,
  label,
  required,
  expected = 'text',
  description,
  problemHint,
  multiline,
}: TextProps) {
  const { t } = useTranslation();
  const { errors } = useScope();
  const id = useId();
  const problem = errors[name];
  // A problem says what to enter, so it takes the hint's place.
  const describedBy = problem ? `${id}-problem` : description ? `${id}-hint` : undefined;
  return (
    <Field data-invalid={problem !== undefined}>
      <FieldLabel htmlFor={id}>
        <LabelText label={label} required={required} />
      </FieldLabel>
      <TextControl
        id={id}
        name={name}
        multiline={multiline}
        inputMode={expected === 'number' || expected === 'percent' ? 'decimal' : undefined}
        aria-required={required}
        aria-invalid={problem !== undefined}
        aria-describedby={describedBy}
      />
      {description && !problem && (
        <FieldDescription id={`${id}-hint`}>{description}</FieldDescription>
      )}
      {problem && (
        <FieldError id={`${id}-problem`}>
          {problemHint ?? problemText(problem, expected, t)}
        </FieldError>
      )}
    </Field>
  );
}

/** An entry's tags, typed with commas. */
export function TagsField() {
  const { t } = useTranslation();
  return (
    <TextField
      name="tags"
      label={t('profile.field.tags')}
      description={t('profile.field.commaHint')}
      expected="tags"
    />
  );
}

const LANG_CODES: Record<Lang, string> = { de: 'DE', en: 'EN' };

/**
 * A text in German and English behind tabs (components.md `BilingualField`): a dot marks a language
 * whose text is missing, and Ctrl/⌘ Alt ←/→ switches. It opens in the UI language if that has text.
 */
export function BilingualField({
  name,
  label,
  required,
  multiline,
}: Pick<TextProps, 'name' | 'label' | 'required' | 'multiline'>) {
  const { t } = useTranslation();
  const { control, errors } = useScope();
  const { bothLanguages } = useEditor();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const { field } = useController({ name, control });
  const texts = field.value as Record<Lang, string>;
  const missing = LANGS.filter((lang) => !texts[lang].trim());
  const [shown, setShown] = useState<Lang>(() => {
    const ui = getLanguage();
    return texts[ui] || missing.length === LANGS.length
      ? ui
      : (LANGS.find((lang) => texts[lang]) ?? ui);
  });
  const problem = errors[name];
  // Nothing to mark while both are empty (the field is just not filled in), or in a profile that
  // uses one language only (decision 0047).
  const gap = bothLanguages && missing.length === 1 ? missing[0] : undefined;

  const onKeyDown = (event: React.KeyboardEvent) => {
    const mod = IS_MAC ? event.metaKey : event.ctrlKey;
    if (!mod || !event.altKey || !/^Arrow(Left|Right)$/.test(event.key)) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = LANGS[(LANGS.indexOf(shown) + step + LANGS.length) % LANGS.length] ?? shown;
    // Render the other language's input first, so it can take the focus.
    flushSync(() => {
      setShown(next);
    });
    root.current?.querySelector<HTMLElement>(`[name="${name}.${next}"]`)?.focus();
  };

  return (
    <Field data-invalid={problem !== undefined} ref={root} onKeyDown={onKeyDown}>
      <Tabs
        className="flex-col"
        value={shown}
        onValueChange={(next) => {
          setShown(next as Lang);
        }}
      >
        <div className="flex items-end justify-between gap-2">
          <FieldLabel htmlFor={`${id}-${shown}`}>
            <LabelText label={label} required={required} />
          </FieldLabel>
          <TabsList aria-label={t('profile.field.languages', { field: label })}>
            {LANGS.map((lang) => (
              <TabsTrigger key={lang} value={lang} className="px-2 text-foreground-secondary">
                {LANG_CODES[lang]}
                <span className="sr-only">
                  {lang === gap
                    ? t('profile.field.languageMissing', { language: LANGUAGE_NAMES[lang] })
                    : LANGUAGE_NAMES[lang]}
                </span>
                {lang === gap && (
                  <span aria-hidden className="size-1.5 rounded-full bg-feedback-warning-fg" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {LANGS.map((lang) => (
          <TabsContent key={lang} value={lang}>
            <TextControl
              id={`${id}-${lang}`}
              name={`${name}.${lang}`}
              commitName={name}
              multiline={multiline}
              lang={lang}
              aria-label={t('profile.field.inLanguage', {
                field: label,
                language: LANGUAGE_NAMES[lang],
              })}
              aria-required={required}
              aria-invalid={problem !== undefined}
              aria-describedby={problem ? `${id}-problem` : gap ? `${id}-hint` : undefined}
            />
          </TabsContent>
        ))}
      </Tabs>
      {gap && (
        <FieldDescription id={`${id}-hint`} className="text-caption">
          {t('profile.field.gap', { language: LANGUAGE_NAMES[gap] })}
        </FieldDescription>
      )}
      {problem && (
        <FieldError id={`${id}-problem`}>{t('profile.field.requiredOneLanguage')}</FieldError>
      )}
    </Field>
  );
}

/** A fixed choice; unless `required`, it may stay open. */
export function ChoiceField({
  name,
  label,
  options,
  required = false,
}: {
  name: string;
  label: string;
  /** `preset`: it always holds a choice, so there is nothing to ask for. */
  required?: boolean | 'preset';
  options: { value: string; label: string }[];
}) {
  const { t } = useTranslation();
  const { control, errors, commit, readOnly } = useScope();
  const id = useId();
  const { field } = useController({ name, control });
  const problem = errors[name];
  const asked = required === true;
  // A needed choice starts with a placeholder, not an option to go back to. The options must stay the
  // same ones: Base UI resets the value when they change under it.
  const items = required
    ? options
    : [{ value: '', label: t('profile.field.noChoice') }, ...options];
  return (
    <Field data-invalid={problem !== undefined}>
      <FieldLabel htmlFor={id}>
        <LabelText label={label} required={asked} />
      </FieldLabel>
      <Select
        items={items}
        value={required && field.value === '' ? null : (field.value as string)}
        disabled={readOnly}
        onValueChange={(value) => {
          field.onChange(value ?? '');
          commit(name);
        }}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-required={asked}
          aria-invalid={problem !== undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
        >
          <SelectValue
            placeholder={required ? t('profile.field.choose') : t('profile.field.noChoice')}
          />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {problem && <FieldError id={`${id}-problem`}>{problemText(problem, 'text', t)}</FieldError>}
    </Field>
  );
}

export function CheckRow({
  label,
  checked,
  disabled,
  onChange,
  children,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  /** Shown after the label, not part of the checkbox's name. */
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <Checkbox
        aria-labelledby={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
      {/* The checkbox is named by this text; clicking the text toggles it too. */}
      {/* eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions -- a larger mouse target for the checkbox beside it */}
      <span
        id={id}
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
      >
        {label}
      </span>
      {children}
    </span>
  );
}

export function FlagField({ name, label }: { name: string; label: string }) {
  const { control, commit, readOnly } = useScope();
  const { field } = useController({ name, control });
  return (
    <CheckRow
      label={label}
      checked={field.value as boolean}
      disabled={readOnly}
      onChange={(checked) => {
        field.onChange(checked);
        commit(name);
      }}
    />
  );
}

const PLACES: { value: Visibility; label: (t: TFunction) => string }[] = [
  { value: 'cv', label: (t) => t('profile.visibility.cv') },
  { value: 'portfolio', label: (t) => t('profile.visibility.portfolio') },
  { value: 'private', label: (t) => t('profile.visibility.private') },
];

/** Where the item may appear. `onSet` stores the choice at once, whatever the other fields hold. */
export function VisibilityField({ onSet }: { onSet: (places: Visibility[]) => void }) {
  const { t } = useTranslation();
  const { control, readOnly } = useScope();
  const { field } = useController({ name: 'visibility', control });
  const chosen = field.value as Visibility[];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="sr-only">{t('profile.visibility.label')}</legend>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span aria-hidden className="text-muted-foreground">
          {t('profile.visibility.label')}
        </span>
        {PLACES.map(({ value, label }) => (
          <CheckRow
            key={value}
            label={label(t)}
            checked={chosen.includes(value)}
            disabled={readOnly}
            onChange={(on) => {
              const next = PLACES.map((place) => place.value).filter((place) =>
                place === value ? on : chosen.includes(place),
              );
              field.onChange(next);
              onSet(next);
            }}
          />
        ))}
      </div>
      {chosen.includes('private') && (
        <p className="text-caption text-muted-foreground">{t('profile.visibility.privateHint')}</p>
      )}
    </fieldset>
  );
}
