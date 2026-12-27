// What the renderer may import at run time (decision 0046): the schemas its forms check against and
// pure helpers. Nothing here reaches files, the network or keys; everything else goes over IPC.
export { Criteria, DEFAULT_WEIGHTS, SOFT_DIMENSIONS, emptyCriteria } from './schema/criteria';
export { normalizeTerm } from './data-index/normalize-term';
export { deepEqual, isRecord } from './json';
export {
  Bullet,
  EducationItem,
  EmploymentType,
  ExperienceItem,
  MasterProfile,
  ProjectItem,
  ReferenceItem,
  SkillItem,
} from './schema/profile';
export { type Lang, LANGS } from './schema/shared';
