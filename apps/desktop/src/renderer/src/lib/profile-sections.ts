// The profile editor's pages and sections (IA §3, wireframe 17): one definition per section with its
// form, its words and what its list shows. The inputs are drawn in components/app/profile/.
import type { Lang, MasterProfile, ProfileSection } from '@career-aid/core';
import type { TFunction } from 'i18next';
import {
  AwardIcon,
  BadgeCheckIcon,
  BookOpenIcon,
  BriefcaseIcon,
  FolderGit2Icon,
  GraduationCapIcon,
  HandHeartIcon,
  LanguagesIcon,
  LinkIcon,
  type LucideIcon,
  PuzzleIcon,
  SparklesIcon,
  TextIcon,
  UsersIcon,
} from 'lucide-react';

import type { Label } from './nav';
import { degreeText, periodText, pickText, type ProfileItem } from './profile';
import {
  awardKind,
  certificateKind,
  educationKind,
  experienceKind,
  formatDateInput,
  type FormKind,
  interestKind,
  languageKind,
  linkKind,
  projectKind,
  publicationKind,
  referenceKind,
  skillKind,
  textKind,
} from './profile-form';

/** The pages in IA order, each with the sections it edits; Personal edits the person instead. */
export const PROFILE_PAGES = {
  personal: [],
  headline: ['headlines', 'summaries'],
  experience: ['experience'],
  education: ['education'],
  projects: ['projects'],
  skills: ['skills'],
  languages: ['languages'],
  certificates: ['certificates'],
  awards: ['awards'],
  volunteering: ['volunteering'],
  publications: ['publications'],
  references: ['references'],
  interests: ['interests'],
  links: ['links'],
} as const satisfies Record<string, readonly ProfileSection[]>;
export type ProfilePageName = keyof typeof PROFILE_PAGES;
export const PAGE_NAMES = Object.keys(PROFILE_PAGES) as ProfilePageName[];

export const isProfilePage = (name: string): name is ProfilePageName =>
  Object.hasOwn(PROFILE_PAGES, name);

export function pageLabel(page: ProfilePageName, t: TFunction): string {
  if (page === 'personal') return t('profile.section.personal');
  if (page === 'headline') return t('profile.section.headline');
  return sectionDef(page).label(t);
}

export interface SectionDef<T extends ProfileItem = ProfileItem> {
  icon: LucideIcon;
  kind: FormKind;
  label: Label;
  add: Label;
  /** The heading of an item not stored yet. */
  newTitle: Label;
  emptyTitle: Label;
  emptyHint: Label;
  title: (item: T, lang: Lang) => string;
  subtitle: (item: T, t: TFunction, lang: Lang) => string;
}

type Item<S extends ProfileSection> = MasterProfile[S][number];
type Choices<V extends string | number> = Record<V, Label>;

export const SKILL_CATEGORIES: Choices<Item<'skills'>['category']> = {
  language: (t) => t('profile.skillCategory.language'),
  framework: (t) => t('profile.skillCategory.framework'),
  tool: (t) => t('profile.skillCategory.tool'),
  method: (t) => t('profile.skillCategory.method'),
  domain: (t) => t('profile.skillCategory.domain'),
  soft: (t) => t('profile.skillCategory.soft'),
  other: (t) => t('profile.skillCategory.other'),
};
export const SKILL_LEVELS: Choices<NonNullable<Item<'skills'>['level']>> = {
  1: (t) => t('profile.skillLevel.1'),
  2: (t) => t('profile.skillLevel.2'),
  3: (t) => t('profile.skillLevel.3'),
  4: (t) => t('profile.skillLevel.4'),
  5: (t) => t('profile.skillLevel.5'),
};
export const LANGUAGE_LEVELS: Choices<Item<'languages'>['level']> = {
  native: (t) => t('profile.languageLevel.native'),
  C2: () => 'C2',
  C1: () => 'C1',
  B2: () => 'B2',
  B1: () => 'B1',
  A2: () => 'A2',
  A1: () => 'A1',
};

/** Parts that are there, on one line. */
const line = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
const day = (iso: string | undefined) => (iso ? formatDateInput(iso) : '');
/** A paragraph as a title: its beginning, cut at a word. */
export const shorten = (text: string, max = 70): string =>
  text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')} …`;

const DEFS: { [S in ProfileSection]: SectionDef<Item<S>> } = {
  headlines: {
    icon: TextIcon,
    kind: textKind,
    label: (t) => t('profile.section.headlines'),
    add: (t) => t('profile.add.headlines'),
    newTitle: (t) => t('profile.new.headlines'),
    emptyTitle: (t) => t('profile.none.headlines'),
    emptyHint: (t) => t('profile.none.headlinesHint'),
    title: (item, lang) => shorten(pickText(item.text, lang)),
    subtitle: (item) => item.tags.join(', '),
  },
  summaries: {
    icon: TextIcon,
    kind: textKind,
    label: (t) => t('profile.section.summaries'),
    add: (t) => t('profile.add.summaries'),
    newTitle: (t) => t('profile.new.summaries'),
    emptyTitle: (t) => t('profile.none.summaries'),
    emptyHint: (t) => t('profile.none.summariesHint'),
    title: (item, lang) => shorten(pickText(item.text, lang)),
    subtitle: (item) => item.tags.join(', '),
  },
  experience: {
    icon: BriefcaseIcon,
    kind: experienceKind,
    label: (t) => t('profile.section.experience'),
    add: (t) => t('profile.add.experience'),
    newTitle: (t) => t('profile.new.experience'),
    emptyTitle: (t) => t('profile.none.experience'),
    emptyHint: (t) => t('profile.none.experienceHint'),
    title: (item, lang) => pickText(item.role, lang),
    subtitle: (item, t) => line(item.organisation, periodText(item, t('profile.period.now'))),
  },
  education: {
    icon: GraduationCapIcon,
    kind: educationKind,
    label: (t) => t('profile.section.education'),
    add: (t) => t('profile.add.education'),
    newTitle: (t) => t('profile.new.education'),
    emptyTitle: (t) => t('profile.none.education'),
    emptyHint: (t) => t('profile.none.educationHint'),
    title: degreeText,
    subtitle: (item, t) => line(item.institution, periodText(item, t('profile.period.now'))),
  },
  projects: {
    icon: FolderGit2Icon,
    kind: projectKind,
    label: (t) => t('profile.section.projects'),
    add: (t) => t('profile.add.projects'),
    newTitle: (t) => t('profile.new.projects'),
    emptyTitle: (t) => t('profile.none.projects'),
    emptyHint: (t) => t('profile.none.projectsHint'),
    title: (item) => item.name,
    subtitle: (item, t) => periodText(item, t('profile.period.now')),
  },
  skills: {
    icon: PuzzleIcon,
    kind: skillKind,
    label: (t) => t('profile.section.skills'),
    add: (t) => t('profile.add.skills'),
    newTitle: (t) => t('profile.new.skills'),
    emptyTitle: (t) => t('profile.none.skills'),
    emptyHint: (t) => t('profile.none.skillsHint'),
    title: (item) => item.name,
    subtitle: (item, t) =>
      line(SKILL_CATEGORIES[item.category](t), item.level && SKILL_LEVELS[item.level](t)),
  },
  languages: {
    icon: LanguagesIcon,
    kind: languageKind,
    label: (t) => t('profile.section.languages'),
    add: (t) => t('profile.add.languages'),
    newTitle: (t) => t('profile.new.languages'),
    emptyTitle: (t) => t('profile.none.languages'),
    emptyHint: (t) => t('profile.none.languagesHint'),
    title: (item) => item.language,
    subtitle: (item, t) => LANGUAGE_LEVELS[item.level](t),
  },
  certificates: {
    icon: BadgeCheckIcon,
    kind: certificateKind,
    label: (t) => t('profile.section.certificates'),
    add: (t) => t('profile.add.certificates'),
    newTitle: (t) => t('profile.new.certificates'),
    emptyTitle: (t) => t('profile.none.certificates'),
    emptyHint: (t) => t('profile.none.certificatesHint'),
    title: (item, lang) => pickText(item.name, lang),
    subtitle: (item) => line(item.issuer, day(item.date)),
  },
  awards: {
    icon: AwardIcon,
    kind: awardKind,
    label: (t) => t('profile.section.awards'),
    add: (t) => t('profile.add.awards'),
    newTitle: (t) => t('profile.new.awards'),
    emptyTitle: (t) => t('profile.none.awards'),
    emptyHint: (t) => t('profile.none.awardsHint'),
    title: (item, lang) => pickText(item.name, lang),
    subtitle: (item) => line(item.issuer, day(item.date)),
  },
  volunteering: {
    icon: HandHeartIcon,
    kind: experienceKind,
    label: (t) => t('profile.section.volunteering'),
    add: (t) => t('profile.add.volunteering'),
    newTitle: (t) => t('profile.new.volunteering'),
    emptyTitle: (t) => t('profile.none.volunteering'),
    emptyHint: (t) => t('profile.none.volunteeringHint'),
    title: (item, lang) => pickText(item.role, lang),
    subtitle: (item, t) => line(item.organisation, periodText(item, t('profile.period.now'))),
  },
  publications: {
    icon: BookOpenIcon,
    kind: publicationKind,
    label: (t) => t('profile.section.publications'),
    add: (t) => t('profile.add.publications'),
    newTitle: (t) => t('profile.new.publications'),
    emptyTitle: (t) => t('profile.none.publications'),
    emptyHint: (t) => t('profile.none.publicationsHint'),
    title: (item) => item.title,
    subtitle: (item) => line(item.venue, day(item.date)),
  },
  references: {
    icon: UsersIcon,
    kind: referenceKind,
    label: (t) => t('profile.section.references'),
    add: (t) => t('profile.add.references'),
    newTitle: (t) => t('profile.new.references'),
    emptyTitle: (t) => t('profile.none.references'),
    emptyHint: (t) => t('profile.none.referencesHint'),
    title: (item) => item.name,
    subtitle: (item, _, lang) => line(item.organisation, pickText(item.relation, lang)),
  },
  interests: {
    icon: SparklesIcon,
    kind: interestKind,
    label: (t) => t('profile.section.interests'),
    add: (t) => t('profile.add.interests'),
    newTitle: (t) => t('profile.new.interests'),
    emptyTitle: (t) => t('profile.none.interests'),
    emptyHint: (t) => t('profile.none.interestsHint'),
    title: (item, lang) => pickText(item.text, lang),
    subtitle: () => '',
  },
  links: {
    icon: LinkIcon,
    kind: linkKind,
    label: (t) => t('profile.section.links'),
    add: (t) => t('profile.add.links'),
    newTitle: (t) => t('profile.new.links'),
    emptyTitle: (t) => t('profile.none.links'),
    emptyHint: (t) => t('profile.none.linksHint'),
    title: (item, lang) => pickText(item.label, lang),
    subtitle: (item) => item.url.replace(/^https?:\/\//, ''),
  },
};

/** A section's definition, for code that handles any section; its functions take its own items. */
export const sectionDef = (section: ProfileSection): SectionDef =>
  DEFS[section] as unknown as SectionDef;
