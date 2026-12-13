export { assertNever } from './assert-never';
export { InMemoryPlatform, type InMemoryPlatformOptions } from './platform/in-memory-platform';
export {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type FileErrorCode,
  type Platform,
  type ProcessInfo,
  byName,
  dataPathSegments,
  newId,
  readTextIfExists,
} from './platform/platform';
export {
  type ClearedLock,
  LOCK_PATH,
  LockFile,
  type LockResult,
  lockText,
  type ReadOnlyReason,
  acquireLock,
} from './platform/lock';
export {
  APP_STATUSES,
  AppStatus,
  Application,
  ChecklistItem,
  Offer,
  Reflection,
  Reminder,
  Round,
  Submission,
} from './schema/application';
export { Company } from './schema/company';
export { Contact, ContactsFile } from './schema/contact';
export { Criteria, DEFAULT_WEIGHTS, SOFT_DIMENSIONS, SoftDimension } from './schema/criteria';
export { CV_SECTION_KINDS, CvSectionKind, CvVariant, Theme } from './schema/cv';
export { DocumentRecord } from './schema/document';
export { Evaluation, FitLabel, SalaryEstimate } from './schema/evaluation';
export { DATA_FILES, type DataFileKindName, formatOf } from './schema/files';
export { DISMISS_REASONS, DismissReason, Job, JobState } from './schema/job';
export { LETTER_TYPES, Letter, LetterType } from './schema/letter';
export { LOCALE_PRESETS, LocalePreset, Manifest } from './schema/manifest';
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
export {
  RunLog,
  SavedSearch,
  SavedSearchesFile,
  Schedule,
  WatchlistFile,
  WatchlistState,
} from './schema/searches';
export {
  Amount,
  Currency,
  Email,
  GeneratedBy,
  HttpUrl,
  I18nText,
  Id,
  ISODate,
  ISODateTime,
  LANGS,
  Lang,
  LanguageTag,
  PayPeriod,
  Percent,
  Provenance,
  Rating,
  Readiness,
  RelativePath,
  Score,
  Sha256,
  StoredFile,
  Tag,
  Text,
  Visibility,
} from './schema/shared';
export { UsageLine } from './schema/usage';
export { parseYaml, stringifyYaml } from './yaml';
