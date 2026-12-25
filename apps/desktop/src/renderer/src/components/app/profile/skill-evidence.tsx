// What proves a skill (spec §6 "Skills with evidence", decisions 0045, 0047): the linked entries, and
// a searchable list to link more. Each tick saves at once, whatever the skill's fields hold.
import type { MasterProfile } from '@career-aid/core';
import { LinkIcon, XIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { getLanguage } from '@/lib/language';
import type { Label } from '@/lib/nav';
import { evidenceEntries, type EvidenceEntry, linkEvidence, searchEvidence } from '@/lib/profile';

import { useEditor } from './editor-context';
import { CheckRow } from './fields';
import { HintLine } from './hint-line';
import { UnconfirmedBadge } from './unconfirmed-badge';
import { useShowAtOnce } from './use-show-at-once';

const GROUPS: { group: EvidenceEntry['group']; label: Label }[] = [
  { group: 'experience', label: (t) => t('profile.section.experience') },
  { group: 'projects', label: (t) => t('profile.section.projects') },
  { group: 'education', label: (t) => t('profile.section.education') },
  { group: 'courses', label: (t) => t('profile.courses.title') },
  { group: 'volunteering', label: (t) => t('profile.section.volunteering') },
];

export function SkillEvidence({ skill }: { skill: MasterProfile['skills'][number] }) {
  const { t } = useTranslation();
  const { profile, readOnly, run } = useEditor();
  const showAtOnce = useShowAtOnce();
  const heading = useRef<HTMLHeadingElement>(null);
  const entries = evidenceEntries(profile, getLanguage());

  const toggle = (itemId: string) => {
    // From the latest profile, not the one drawn: a second click may come before the next render,
    // and must undo the first.
    let on = true;
    showAtOnce((latest) => {
      on = !latest.skills.find(({ id }) => id === skill.id)?.evidence.includes(itemId);
      return linkEvidence(latest, skill.id, itemId, on);
    });
    void run({
      edit: () => ({ op: on ? 'link-evidence' : 'unlink-evidence', skillId: skill.id, itemId }),
    });
  };

  return (
    <section aria-label={t('profile.evidence.title')} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
          {t('profile.evidence.title')}
        </h3>
        {!readOnly && <EvidencePicker skill={skill} entries={entries} onToggle={toggle} />}
      </div>
      {skill.evidence.length === 0 ? (
        <HintLine>{t('profile.evidence.noneHint')}</HintLine>
      ) : (
        <ul aria-label={t('profile.evidence.title')} className="flex flex-col gap-2">
          {skill.evidence.map((id) => {
            // A link typed into the file may name nothing: it is shown, so it can be removed.
            const entry = entries.find((each) => each.id === id);
            const name = entry?.title ?? t('profile.evidence.unknown');
            return (
              <li
                key={id}
                className={`flex items-center gap-2 rounded-lg border bg-background p-2 pl-3 ${entry?.verified ? 'border-border' : 'border-dashed border-input'}`}
              >
                <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                  <span className="max-w-full break-words">{name}</span>
                  {entry?.place && (
                    <span className="text-caption text-foreground-secondary">{entry.place}</span>
                  )}
                  {entry && !entry.verified && <UnconfirmedBadge />}
                </span>
                {!readOnly && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('profile.evidence.remove', { name })}
                    onClick={() => {
                      toggle(id);
                      // The row that holds the focus goes.
                      heading.current?.focus();
                    }}
                  >
                    <XIcon aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function EvidencePicker({
  skill,
  entries,
  onToggle,
}: {
  skill: MasterProfile['skills'][number];
  entries: EvidenceEntry[];
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { failure } = useEditor();
  const id = useId();
  const [query, setQuery] = useState('');
  const found = searchEvidence(entries, query);
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) setQuery('');
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <LinkIcon aria-hidden />
        {t('profile.evidence.link')}
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('profile.evidence.pick', { name: skill.name })}</DialogTitle>
          <DialogDescription>{t('profile.evidence.pickHint')}</DialogDescription>
        </DialogHeader>
        {entries.length > 0 && (
          <Input
            type="search"
            aria-label={t('profile.evidence.search')}
            placeholder={t('profile.evidence.search')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        )}
        <div className="-mx-1 flex max-h-[45vh] flex-col gap-4 overflow-y-auto px-1 py-1">
          {GROUPS.map(({ group, label }) => {
            const rows = found.filter((entry) => entry.group === group);
            return rows.length === 0 ? null : (
              <div
                key={group}
                role="group"
                aria-labelledby={`${id}-${group}`}
                className="flex flex-col gap-2"
              >
                <h3 id={`${id}-${group}`} className="text-caption text-foreground-secondary">
                  {label(t)}
                </h3>
                {rows.map((entry) => (
                  <CheckRow
                    key={entry.id}
                    label={[entry.title, entry.place].filter(Boolean).join(' · ')}
                    checked={skill.evidence.includes(entry.id)}
                    disabled={false}
                    onChange={() => {
                      onToggle(entry.id);
                    }}
                  >
                    {!entry.verified && <UnconfirmedBadge />}
                  </CheckRow>
                ))}
              </div>
            );
          })}
          {found.length === 0 && (
            <p className="text-muted-foreground">
              {entries.length === 0 ? t('profile.evidence.nothing') : t('profile.evidence.noMatch')}
            </p>
          )}
        </div>
        {/* The page's own message is behind the dialog. */}
        {failure && (
          <p role="alert" className="text-feedback-warning-fg">
            {t('profile.evidence.failed')}
          </p>
        )}
        <DialogClose render={<Button variant="secondary" className="justify-self-end" />}>
          {t('profile.action.done')}
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
