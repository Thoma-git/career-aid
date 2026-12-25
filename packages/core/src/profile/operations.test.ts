import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  Bullet,
  EducationItem,
  ExperienceItem,
  MasterProfile,
  ProjectItem,
  SkillItem,
} from '../schema/profile';
import { arbitraryFor } from '../schema/testing/arbitrary';
import { sampleOf, sampleValue } from '../schema/testing/sample';
import {
  type EditContext,
  PROFILE_SECTIONS,
  ProfileEdit,
  ProfileEditError,
  allIds,
  applyProfileEdit,
  emptyProfile,
} from './operations';

const id = (n: number) => `01JF${String(n).padStart(22, '0')}`;
const EXP = id(1);
const EXP2 = id(2);
const BULLET = id(3);
const BULLET2 = id(4);
const EDU = id(5);
const COURSE = id(6);
const PROJECT = id(7);
const SKILL = id(8);
const HEADLINE = id(9);
const NOW = '2026-12-25T10:00:00.000Z';

/** Hands out ids from 100 up, so tests can name the next one. */
function context(): EditContext & { next: (offset?: number) => string } {
  let n = 100;
  return {
    newId: () => id(n++),
    now: () => NOW,
    next: (offset = 0) => id(n + offset),
  };
}

const verified = {
  source: 'cv-import',
  verified: true,
  verifiedAt: '2026-12-01T09:00:00.000Z',
} as const;

const profile = (): MasterProfile =>
  sampleValue('profile', {
    headlines: [{ id: HEADLINE, provenance: verified, text: { en: 'Engineer' }, tags: [] }],
    summaries: [],
    links: [],
    experience: [
      sampleOf(ExperienceItem, {
        id: EXP,
        provenance: verified,
        visibility: ['cv'],
        bullets: [sampleOf(Bullet, { id: BULLET }), sampleOf(Bullet, { id: BULLET2 })],
      }),
      sampleOf(ExperienceItem, { id: EXP2, bullets: [], provenance: verified }),
    ],
    education: [
      sampleOf(EducationItem, {
        id: EDU,
        provenance: { source: 'manual', verified: false },
        bullets: [],
        courses: [{ id: COURSE, name: { en: 'Statistics' }, tags: [] }],
      }),
    ],
    projects: [sampleOf(ProjectItem, { id: PROJECT, bullets: [] })],
    skills: [sampleOf(SkillItem, { id: SKILL, evidence: [EXP, COURSE] })],
    languages: [],
    certificates: [],
    awards: [],
    volunteering: [],
    publications: [],
    references: [],
    interests: [],
  });

const apply = (edit: ProfileEdit, from: MasterProfile | null = profile(), ctx = context()) =>
  applyProfileEdit(from, ProfileEdit.parse(edit), ctx);

/** The value, which the test's own fixture guarantees. */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('missing fixture value');
  return value;
}

const codeOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof ProfileEditError) return error.code;
    throw error;
  }
  return 'no error';
};

describe('ProfileEdit schema', () => {
  it('refuses an add that names an id or a field the section does not have', () => {
    const item = { provenance: verified, text: { en: 'New' }, tags: [] };
    expect(ProfileEdit.safeParse({ op: 'add', section: 'headlines', item }).success).toBe(true);
    expect(
      ProfileEdit.safeParse({ op: 'add', section: 'headlines', item: { ...item, id: HEADLINE } })
        .success,
    ).toBe(false);
    expect(
      ProfileEdit.safeParse({ op: 'add', section: 'headlines', item: { ...item, extra: 1 } })
        .success,
    ).toBe(false);
  });

  it('allows courses only on education and bullets only on items that hold them', () => {
    const move = (section: string, list: string) =>
      ProfileEdit.safeParse({ op: 'move', section, itemId: EXP, list, id: BULLET, to: 0 }).success;
    expect(move('experience', 'bullets')).toBe(true);
    expect(move('education', 'courses')).toBe(true);
    expect(move('experience', 'courses')).toBe(false);
    expect(move('skills', 'bullets')).toBe(false);
  });
});

describe('applyProfileEdit', () => {
  describe('add', () => {
    it('gives the item a new id and puts it at the end, or where asked', () => {
      const ctx = context();
      const added = ctx.next();
      const { profile: next, changes } = apply(
        {
          op: 'add',
          section: 'headlines',
          item: { provenance: verified, text: { de: 'Neu' }, tags: [] },
          at: 0,
        },
        profile(),
        ctx,
      );
      expect(next.headlines.map((h) => h.id)).toEqual([added, HEADLINE]);
      expect(changes).toEqual([{ section: 'headlines', itemId: added, action: 'created' }]);

      const atEnd = apply({
        op: 'add',
        section: 'headlines',
        item: { provenance: verified, text: { de: 'Neu' }, tags: [] },
      });
      expect(atEnd.profile.headlines[0]?.id).toBe(HEADLINE);
    });

    it('adds a bullet to an item and names the item and the bullet', () => {
      const ctx = context();
      const added = ctx.next();
      const { profile: next, changes } = apply(
        {
          op: 'add',
          section: 'experience',
          itemId: EXP,
          list: 'bullets',
          item: { text: { en: 'Cut build time by 40 %' }, tags: ['ci'], metrics: ['40 %'] },
          at: 1,
        },
        profile(),
        ctx,
      );
      expect(next.experience[0]?.bullets.map((b) => b.id)).toEqual([BULLET, added, BULLET2]);
      expect(changes).toEqual([
        {
          section: 'experience',
          itemId: EXP,
          nested: { list: 'bullets', id: added },
          action: 'created',
        },
      ]);
    });

    it('refuses a bullet for an item that is not there', () => {
      expect(
        codeOf(() =>
          apply({
            op: 'add',
            section: 'projects',
            itemId: EXP,
            list: 'bullets',
            item: { text: { en: 'x' }, tags: [] },
          }),
        ),
      ).toBe('not-found');
    });

    it('refuses an item the full profile schema rejects', () => {
      const error = (() => {
        try {
          // Past the IPC schema, so only the profile check can catch it.
          const edit = {
            op: 'add',
            section: 'headlines',
            item: { provenance: verified, text: {}, tags: [] },
          } as const;
          applyProfileEdit(profile(), edit as unknown as ProfileEdit, context());
        } catch (e) {
          return e as ProfileEditError;
        }
        return null;
      })();
      expect(error?.code).toBe('invalid-item');
      expect(error?.issues[0]?.path).toEqual(['headlines', 1, 'text']);
    });
  });

  describe('update', () => {
    it('replaces the item with the same id, provenance as sent', () => {
      const before = profile();
      const item = {
        ...must(before.experience[1]),
        organisation: 'Example Labs',
        provenance: { source: 'manual', verified: false } as const,
      };
      const { profile: next, changes } = apply(
        { op: 'update', section: 'experience', item },
        before,
      );
      expect(next.experience[1]).toEqual(item);
      expect(changes).toEqual([{ section: 'experience', itemId: EXP2, action: 'updated' }]);
    });

    it('refuses an unknown id and an id another item uses', () => {
      const before = profile();
      expect(
        codeOf(() =>
          apply({
            op: 'update',
            section: 'headlines',
            item: { id: id(99), provenance: verified, text: { en: 'x' }, tags: [] },
          }),
        ),
      ).toBe('not-found');
      const clash = { ...must(before.experience[1]), bullets: [sampleOf(Bullet, { id: BULLET })] };
      expect(
        codeOf(() => apply({ op: 'update', section: 'experience', item: clash }, before)),
      ).toBe('duplicate-id');
    });

    it('reports nothing when the item is unchanged', () => {
      const before = profile();
      const { changes } = apply(
        { op: 'update', section: 'experience', item: must(before.experience[0]) },
        before,
      );
      expect(changes).toEqual([]);
    });
  });

  describe('delete', () => {
    it('removes the item and its evidence links, naming each skill it changed', () => {
      const { profile: next, changes } = apply({ op: 'delete', section: 'experience', id: EXP });
      expect(next.experience.map((e) => e.id)).toEqual([EXP2]);
      expect(next.skills[0]?.evidence).toEqual([COURSE]);
      expect(changes).toEqual([
        { section: 'experience', itemId: EXP, action: 'deleted' },
        { section: 'skills', itemId: SKILL, action: 'updated' },
      ]);
    });

    it("removes an education item's courses from the evidence too", () => {
      const { profile: next } = apply({ op: 'delete', section: 'education', id: EDU });
      expect(next.skills[0]?.evidence).toEqual([EXP]);
    });

    it('deletes a course and unlinks it', () => {
      const { profile: next, changes } = apply({
        op: 'delete',
        section: 'education',
        itemId: EDU,
        list: 'courses',
        id: COURSE,
      });
      expect(next.education[0]?.courses).toEqual([]);
      expect(next.skills[0]?.evidence).toEqual([EXP]);
      expect(changes).toHaveLength(2);
    });

    it('refuses an id that is not there', () => {
      expect(codeOf(() => apply({ op: 'delete', section: 'skills', id: EXP }))).toBe('not-found');
    });
  });

  describe('move', () => {
    it('moves an item, clamping the place to the list', () => {
      const { profile: next, changes } = apply({
        op: 'move',
        section: 'experience',
        id: EXP,
        to: 9,
      });
      expect(next.experience.map((e) => e.id)).toEqual([EXP2, EXP]);
      expect(changes).toEqual([{ section: 'experience', itemId: EXP, action: 'moved' }]);
    });

    it('moves a bullet within its item', () => {
      const { profile: next } = apply({
        op: 'move',
        section: 'experience',
        itemId: EXP,
        list: 'bullets',
        id: BULLET2,
        to: 0,
      });
      expect(next.experience[0]?.bullets.map((b) => b.id)).toEqual([BULLET2, BULLET]);
    });

    it('reports nothing for a move to the same place', () => {
      expect(apply({ op: 'move', section: 'experience', id: EXP, to: 0 }).changes).toEqual([]);
    });
  });

  describe('duplicate', () => {
    it('copies an item after the original with new ids, as an unverified manual draft', () => {
      const ctx = context();
      const [copyId, bulletA, bulletB] = [ctx.next(), ctx.next(1), ctx.next(2)];
      const before = profile();
      const { profile: next, changes } = apply(
        { op: 'duplicate', section: 'experience', id: EXP },
        before,
        ctx,
      );
      const copy = must(next.experience[1]);
      expect(next.experience.map((e) => e.id)).toEqual([EXP, copyId, EXP2]);
      expect(copy.bullets.map((b) => b.id)).toEqual([bulletA, bulletB]);
      expect(copy.provenance).toEqual({ source: 'manual', verified: false });
      expect(copy.organisation).toBe(before.experience[0]?.organisation);
      expect(next.skills[0]?.evidence).toEqual([EXP, COURSE]);
      expect(changes).toEqual([{ section: 'experience', itemId: copyId, action: 'created' }]);
    });

    it("gives an education copy's courses new ids", () => {
      const ctx = context();
      const { profile: next } = apply(
        { op: 'duplicate', section: 'education', id: EDU },
        profile(),
        ctx,
      );
      expect(next.education[1]?.courses[0]?.id).not.toBe(COURSE);
      expect(new Set(allIds(next)).size).toBe(allIds(next).length);
    });

    it('copies a bullet within its item', () => {
      const ctx = context();
      const copyId = ctx.next();
      const { profile: next } = apply(
        { op: 'duplicate', section: 'experience', itemId: EXP, list: 'bullets', id: BULLET },
        profile(),
        ctx,
      );
      expect(next.experience[0]?.bullets.map((b) => b.id)).toEqual([BULLET, copyId, BULLET2]);
    });
  });

  describe('set-person', () => {
    const person = { firstName: 'Jane', lastName: 'Doe', email: 'jane.doe@example.com' };

    it('creates the profile with empty sections when there is none', () => {
      const { profile: next, changes } = apply({ op: 'set-person', person }, null);
      expect(next).toEqual(emptyProfile(person));
      expect(MasterProfile.safeParse(next).success).toBe(true);
      expect(changes).toEqual([{ section: 'person', action: 'created' }]);
    });

    it('replaces the person of an existing profile', () => {
      const { profile: next, changes } = apply({ op: 'set-person', person });
      expect(next.person).toEqual(person);
      expect(changes).toEqual([{ section: 'person', action: 'updated' }]);
    });

    it('refuses every other edit while there is no profile', () => {
      expect(codeOf(() => apply({ op: 'delete', section: 'skills', id: SKILL }, null))).toBe(
        'no-profile',
      );
    });
  });

  describe('set-verified', () => {
    it('reaches every section: an imported headline or language can wait to be confirmed', () => {
      for (const section of PROFILE_SECTIONS) {
        const edit = { op: 'set-verified', section, id: HEADLINE, verified: false };
        expect(ProfileEdit.safeParse(edit).success, section).toBe(true);
      }
      const { profile: next } = apply({
        op: 'set-verified',
        section: 'headlines',
        id: HEADLINE,
        verified: false,
      });
      expect(next.headlines[0]?.provenance).toEqual({ source: 'cv-import', verified: false });
    });

    it('confirms an item with the time, and takes it back without one', () => {
      const confirmed = apply({
        op: 'set-verified',
        section: 'education',
        id: EDU,
        verified: true,
      });
      const source = must(profile().education[0]).provenance.source;
      expect(confirmed.profile.education[0]?.provenance).toEqual({
        source,
        verified: true,
        verifiedAt: NOW,
      });
      expect(confirmed.changes).toEqual([{ section: 'education', itemId: EDU, action: 'updated' }]);

      const undone = apply({ op: 'set-verified', section: 'experience', id: EXP, verified: false });
      expect(undone.profile.experience[0]?.provenance).toEqual({
        source: 'cv-import',
        verified: false,
      });
    });

    it('reports nothing when the item is already in that state', () => {
      expect(
        apply({ op: 'set-verified', section: 'experience', id: EXP, verified: true }).changes,
      ).toEqual([]);
    });
  });

  describe('set-visibility', () => {
    it('stores the places once each, in a fixed order', () => {
      const { profile: next } = apply({
        op: 'set-visibility',
        section: 'experience',
        id: EXP,
        visibility: ['private', 'cv', 'private'],
      });
      expect(next.experience[0]?.visibility).toEqual(['cv', 'private']);
    });

    it('reports nothing when the places are the same', () => {
      expect(
        apply({ op: 'set-visibility', section: 'experience', id: EXP, visibility: ['cv'] }).changes,
      ).toEqual([]);
    });
  });

  describe('evidence', () => {
    it('unlinks the courses an education update drops', () => {
      const before = profile();
      const edu = { ...must(before.education[0]), courses: [] };
      const { profile: next, changes } = apply(
        { op: 'update', section: 'education', item: edu },
        before,
      );
      expect(next.skills[0]?.evidence).toEqual([EXP]);
      expect(changes).toEqual([
        { section: 'education', itemId: EDU, action: 'updated' },
        { section: 'skills', itemId: SKILL, action: 'updated' },
      ]);
    });

    it('checks the evidence a skill is added or updated with, but keeps what it had', () => {
      const before = profile();
      const skill = must(before.skills[0]);
      const added = { ...skill, evidence: [PROJECT] } as Omit<typeof skill, 'id'> & { id?: string };
      delete added.id;
      expect(apply({ op: 'add', section: 'skills', item: added }, before).changes).toHaveLength(1);
      expect(
        codeOf(() =>
          apply({ op: 'add', section: 'skills', item: { ...added, evidence: [HEADLINE] } }, before),
        ),
      ).toBe('invalid-evidence');
      expect(
        codeOf(() =>
          apply(
            {
              op: 'update',
              section: 'skills',
              item: { ...skill, evidence: [...skill.evidence, BULLET] },
            },
            before,
          ),
        ),
      ).toBe('invalid-evidence');

      const stale = { ...before, skills: [{ ...skill, evidence: [id(99)] }] };
      const renamed = { ...skill, evidence: [id(99)], name: 'Renamed' };
      expect(apply({ op: 'update', section: 'skills', item: renamed }, stale).changes).toHaveLength(
        1,
      );
    });

    it('links a project, a volunteering role or an education item to a skill', () => {
      const { profile: next, changes } = apply({
        op: 'link-evidence',
        skillId: SKILL,
        itemId: PROJECT,
      });
      expect(next.skills[0]?.evidence).toEqual([EXP, COURSE, PROJECT]);
      expect(changes).toEqual([{ section: 'skills', itemId: SKILL, action: 'updated' }]);
      expect(apply({ op: 'link-evidence', skillId: SKILL, itemId: EDU }).changes).toHaveLength(1);
    });

    it('refuses items that prove nothing, and an unknown skill', () => {
      expect(codeOf(() => apply({ op: 'link-evidence', skillId: SKILL, itemId: HEADLINE }))).toBe(
        'invalid-evidence',
      );
      expect(codeOf(() => apply({ op: 'link-evidence', skillId: SKILL, itemId: BULLET }))).toBe(
        'invalid-evidence',
      );
      expect(codeOf(() => apply({ op: 'link-evidence', skillId: EXP, itemId: PROJECT }))).toBe(
        'not-found',
      );
    });

    it('unlinks, and reports nothing for a link that is already there or already gone', () => {
      expect(
        apply({ op: 'unlink-evidence', skillId: SKILL, itemId: EXP }).profile.skills[0]?.evidence,
      ).toEqual([COURSE]);
      expect(apply({ op: 'link-evidence', skillId: SKILL, itemId: EXP }).changes).toEqual([]);
      expect(apply({ op: 'unlink-evidence', skillId: SKILL, itemId: PROJECT }).changes).toEqual([]);
    });
  });

  it('never changes the profile it was given', () => {
    const before = profile();
    const copy = JSON.parse(JSON.stringify(before)) as MasterProfile;
    apply({ op: 'delete', section: 'experience', id: EXP }, before);
    apply({ op: 'duplicate', section: 'education', id: EDU }, before);
    expect(before).toEqual(copy);
  });

  it('keeps any profile valid with unique ids through a duplicate and a delete (property)', () => {
    fc.assert(
      fc.property(arbitraryFor(MasterProfile), (generated) => {
        const start = generated as MasterProfile;
        if (new Set(allIds(start)).size !== allIds(start).length) return;
        const target = start.education[0];
        if (!target) return;
        let n = 0;
        const ctx: EditContext = {
          newId: () => `01ZZ${String(n++).padStart(22, '0')}`,
          now: () => NOW,
        };
        const copied = applyProfileEdit(
          start,
          { op: 'duplicate', section: 'education', id: target.id },
          ctx,
        ).profile;
        const gone = applyProfileEdit(
          copied,
          { op: 'delete', section: 'education', id: target.id },
          ctx,
        ).profile;
        for (const next of [copied, gone]) {
          expect(MasterProfile.safeParse(next).success).toBe(true);
          expect(new Set(allIds(next)).size).toBe(allIds(next).length);
        }
        const unlinked = [target.id, ...target.courses.map((course) => course.id)];
        for (const gone_ of unlinked)
          expect(gone.skills.flatMap((s) => s.evidence)).not.toContain(gone_);
      }),
      { numRuns: 50 },
    );
  });
});
