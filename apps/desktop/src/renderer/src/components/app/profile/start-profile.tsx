// A workspace without a profile (decision 0046): the first and last name create it, since core
// stores nothing about a person it can't name (decision 0045). The Personal page has the rest.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { profileQuery } from '@/lib/profile-query';
import { trpc } from '@/trpc';

export function StartProfile({ root }: { root: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [name, setName] = useState({ firstName: '', lastName: '' });
  const [tried, setTried] = useState(false);
  const id = useId();
  const person = { firstName: name.firstName.trim(), lastName: name.lastName.trim() };

  const create = useMutation({
    mutationKey: ['profile', 'create'],
    scope: { id: 'profile' },
    mutationFn: async () => {
      // The file may have arrived meanwhile (a sync client): setting the person on it would replace
      // the contact details it holds, so it is shown instead.
      const now = await trpc.profile.get.query();
      if (now.outcome === 'refused') throw new Error(now.code);
      if (now.profile) {
        client.setQueryData(profileQuery(root).queryKey, now);
        return;
      }
      const result = await trpc.profile.edit.mutate({ op: 'set-person', person });
      if (result.outcome === 'refused') throw new Error(result.code);
      client.setQueryData(profileQuery(root).queryKey, {
        outcome: 'loaded',
        profile: result.profile,
      });
    },
  });

  const field = (key: 'firstName' | 'lastName', label: string) => {
    const missing = tried && !person[key];
    return (
      <Field data-invalid={missing}>
        <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
        <Input
          id={`${id}-${key}`}
          value={name[key]}
          aria-required
          aria-invalid={missing}
          aria-describedby={missing ? `${id}-${key}-problem` : undefined}
          onChange={(event) => {
            setName({ ...name, [key]: event.target.value });
          }}
        />
        {missing && (
          <FieldError id={`${id}-${key}-problem`}>{t('profile.field.required')}</FieldError>
        )}
      </Field>
    );
  };

  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      className="flex max-w-md flex-col gap-5 rounded-lg border border-border bg-card p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (person.firstName && person.lastName && !create.isPending) create.mutate();
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-section-title">
          {t('profile.start.title')}
        </h2>
        <p className="text-muted-foreground">{t('profile.start.description')}</p>
      </div>
      {field('firstName', t('profile.field.firstName'))}
      {field('lastName', t('profile.field.lastName'))}
      {create.isError && (
        <p role="alert" className="text-feedback-warning-fg">
          {t('workspace.failed')}
        </p>
      )}
      <Button
        type="submit"
        focusableWhenDisabled
        disabled={create.isPending}
        className="self-start"
      >
        {t('profile.start.action')}
      </Button>
    </form>
  );
}
