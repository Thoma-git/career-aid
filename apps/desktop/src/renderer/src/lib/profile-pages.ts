// The pages of the profile editor (IA §3). Types only are imported: the route's file, which loads at
// start, checks the page's name here, and must not bring Zod with it (lib/zod.ts).
import type { ProfileSection } from '@career-aid/core';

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
