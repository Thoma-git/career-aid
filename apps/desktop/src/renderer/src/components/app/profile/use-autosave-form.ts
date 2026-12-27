// A form that saves as the person goes (decision 0046): leaving a field stores the item if all of it
// fits, and otherwise says at the field what is missing. Outside changes flow in around unsaved text.
import { useCallback, useEffect, useRef, useState } from 'react';
import { type FieldValues, useForm } from 'react-hook-form';

import { deepEqual } from '@career-aid/core/forms';

import type { MasterProfile, ProfileChange, ProfileEdit } from '@career-aid/core';

import { type FormTarget, saveEdit } from '@/lib/profile';
import { type FieldProblem, type FormKind, isDirty, mergeForm } from '@/lib/profile-form';

import { useEditor } from './editor-context';
import type { Guard, Saver } from './use-saver';

/** The stored entry's id; the person and the criteria have none, but are always stored. */
const idOf = (item: object): string => ('id' in item ? String(item.id) : 'single');

/** The form of one profile entry, or of the person. */
export function useAutosaveForm<T extends object>({
  kind,
  target,
  item,
  onCreated,
}: {
  kind: FormKind<T>;
  target: FormTarget;
  item: T | undefined;
  onCreated?: (id: string) => void;
}) {
  return useAutosave<T, MasterProfile, ProfileEdit, ProfileChange[]>({
    saver: useEditor(),
    kind,
    item,
    toEdit: (profile, id, form, base) => saveEdit(kind, target, profile, id, form, base),
    createdId: ([change]) => change?.nested?.id ?? change?.itemId ?? null,
    ...(onCreated && { onCreated }),
  });
}

export function useAutosave<T extends object, Doc, Edit, Saved>({
  saver,
  kind,
  item,
  toEdit,
  createdId = () => null,
  adjust = (_current, merged) => merged,
  onCreated,
}: {
  saver: Pick<Saver<Doc, Edit, Saved>, 'run' | 'guard'>;
  kind: FormKind<T>;
  /** The edit that stores `form`, whose fields differ from `base` where the person changed them. */
  toEdit: (doc: Doc, id: string | null, form: FieldValues, base: FieldValues) => Edit | null;
  /** The id a new entry got. */
  createdId?: (saved: Saved) => string | null;
  /** Last word on the form after the file changed. */
  adjust?: (current: FieldValues, merged: FieldValues) => FieldValues;
  /** Undefined for a new entry, until its first save. */
  item: T | undefined;
  /** The new entry was stored under this id. */
  onCreated?: (id: string) => void;
}) {
  const { run, guard } = saver;
  const [initial] = useState<FieldValues>(() => (item ? kind.toForm(item) : kind.empty()));
  const { control, getValues, reset } = useForm({ defaultValues: initial });
  const [errors, setErrors] = useState<Record<string, FieldProblem>>({});
  /** The form as last stored: what differs from it is unsaved. */
  const base = useRef<FieldValues>(initial);
  const id = useRef(item ? idOf(item) : null);
  const visited = useRef(new Set<string>());
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const abandoned = useRef(false);
  const settling = useRef<() => Promise<boolean>>(() => Promise.resolve(true));

  // The callbacks below keep their identity for the form's life, so they read these from here.
  const latest = useRef({ item, toEdit, createdId, adjust, onCreated });
  useEffect(() => {
    latest.current = { item, toEdit, createdId, adjust, onCreated };
  });

  const check = useCallback(
    (everyField: boolean) => {
      const built = kind.build(getValues(), latest.current.item ?? null);
      const found = built.ok ? {} : built.errors;
      const seen = (name: string) => {
        const [group, inner] = name.split('.');
        // A thesis grade without a title: the title is asked for once the group was used.
        return inner === undefined
          ? visited.current.has(name)
          : [...visited.current].some((each) => each.startsWith(`${group ?? ''}.`));
      };
      // A new entry isn't nagged about fields not reached yet. A stored one says all that keeps it
      // from being saved, or its next edits would silently stay unsaved.
      const all = everyField || id.current !== null;
      setErrors(Object.fromEntries(Object.entries(found).filter(([name]) => all || seen(name))));
      return built.ok;
    },
    [kind, getValues],
  );

  const [self] = useState<Guard>(() => ({ settle: () => settling.current() }));
  const save = useCallback(() => {
    const sent = structuredClone(getValues());
    saving.current = run({
      form: self,
      edit: (doc) => latest.current.toEdit(doc, id.current, sent, base.current),
      onSaved: (saved) => {
        base.current = sent;
        if (id.current !== null) return;
        id.current = latest.current.createdId(saved);
        if (id.current !== null) latest.current.onCreated?.(id.current);
      },
    });
    return saving.current;
  }, [run, kind, getValues, self]);

  /** The person left the field `name`, or chose a value in it. */
  const commit = useCallback(
    (name: string) => {
      visited.current.add(name);
      if (check(false) && isDirty(kind, base.current, getValues())) void save();
    },
    [check, save, kind, getValues],
  );

  const settle = useCallback(async () => {
    await saving.current;
    if (abandoned.current || !isDirty(kind, base.current, getValues())) return true;
    return check(true) && (await save());
  }, [check, save, kind, getValues]);
  useEffect(() => {
    settling.current = settle;
  }, [settle]);
  useEffect(() => guard(self), [guard, self]);

  useEffect(() => {
    if (!item) return;
    const incoming = kind.toForm(item);
    const current = getValues();
    const merged = latest.current.adjust(
      current,
      mergeForm<FieldValues>(base.current, current, incoming),
    );
    base.current = incoming;
    if (!deepEqual(merged, current)) reset(merged);
  }, [item, kind, getValues, reset]);

  /** The entry is being deleted: its text needs no saving any more. */
  const abandon = useCallback(() => {
    abandoned.current = true;
  }, []);

  return { control, errors, commit, guard: self, settle, abandon };
}
