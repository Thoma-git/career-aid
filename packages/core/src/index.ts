export {
  APP_CONFIG_FILE,
  APP_CONFIG_VERSION,
  AppConfig,
  type AppConfigIssue,
  type AppConfigStore,
  KnownFolder,
  WORKSPACE_ACCENTS,
  WorkspaceAccent,
  loadAppConfig,
} from './app-config/app-config';
export { SYNC_SERVICES, type SyncService, syncServiceOf } from './platform/sync';
export { assertNever } from './assert-never';
export { errorTag } from './error-tag';
export {
  BackupError,
  type BackupErrorCode,
  type BackupResult,
  type Backups,
  type FileRestore,
  type FolderRestore,
  type PruneResult,
  createBackups,
  isBackedUp,
} from './backup/backups';
export {
  BACKUP_REASONS,
  type BackupInfo,
  type BackupReason,
  parseBackupName,
} from './backup/names';
export { DEFAULT_RETENTION, type RetentionPolicy } from './backup/retention';
export {
  type DataIndex,
  INDEXED_KINDS,
  type IndexEntry,
  type IndexKey,
  type IndexedKind,
  SEARCH_KINDS,
  type SearchHit,
  type SearchKind,
  type SearchOptions,
  createDataIndex,
} from './data-index/data-index';
export { type LoadedIndex, loadIndex } from './data-index/load';
export {
  type CommitMessage,
  GIT_DIR,
  type GitCommit,
  GitError,
  type GitErrorCode,
  type GitRepo,
  type GitState,
  type GitUnavailableReason,
  assertGitState,
  isCommitId,
  isOwnGitConfig,
  isSupportedGit,
  parseGitVersion,
} from './platform/git';
export {
  type FileRestoreResult,
  type FolderRestoreResult,
  GITIGNORE,
  type History,
  HistoryError,
  type HistoryErrorCode,
  type HistoryOptions,
  type HistoryStatus,
  createHistory,
} from './history/history';
export { type SavedChange } from './history/messages';
export { InMemoryPlatform, type InMemoryPlatformOptions } from './platform/in-memory-platform';
export {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type FileErrorCode,
  type FolderLocation,
  type Platform,
  type ProcessInfo,
  type Watch,
  type WatchEvent,
  BACKUPS_DIR,
  assertBackupPath,
  assertQuarantineMove,
  QUARANTINE_DIR,
  byName,
  dataPathSegments,
  isWatchIgnored,
  newId,
  readTextIfExists,
} from './platform/platform';
export {
  type ClearedLock,
  LOCK_PATH,
  LockFile,
  LockHeldReason,
  type LockResult,
  NewerSchemaReason,
  lockText,
  type ReadOnlyLock,
  ReadOnlyReason,
  type WriteLock,
  acquireLock,
  readOnlyFolder,
} from './platform/lock';
export {
  type MigrateOptions,
  type MigrationBackup,
  type MigrationResult,
  type StepResult,
  migrateFolder,
} from './migration/migrate';
export {
  MIGRATIONS,
  type MigratedKind,
  type Migration,
  MigrationError,
  type MigrationErrorCode,
  type Transform,
} from './migration/migration';
export {
  CREATE_FOLDER_ERROR_CODES,
  CREATE_WARNINGS,
  CreateFolderError,
  type CreateFolderErrorCode,
  type CreateWarning,
  type CreatedFolder,
  type ManifestFields,
  SUBFOLDER,
  createDataFolder,
} from './repository/create';
export { LAYOUT_DIRS, ensureLayout } from './repository/layout';
export { type FileKey, dataKindOf, matchPath, pathFor, postingTextPath } from './repository/paths';
export {
  type FileInput,
  type FileValue,
  type Repository,
  RepositoryError,
  type RepositoryErrorCode,
  type SchemaIssue,
  createRepository,
} from './repository/repository';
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
export {
  Criteria,
  DEFAULT_WEIGHTS,
  SOFT_DIMENSIONS,
  SoftDimension,
  emptyCriteria,
} from './schema/criteria';
export { CV_SECTION_KINDS, CvSectionKind, CvVariant, DEFAULT_THEME_ID, Theme } from './schema/cv';
export { DocumentRecord } from './schema/document';
export { Evaluation, FitLabel, SalaryEstimate } from './schema/evaluation';
export { DATA_FILES, type DataFileKindName, formatOf } from './schema/files';
export { DISMISS_REASONS, DismissReason, Job, JobState } from './schema/job';
export { LETTER_TYPES, Letter, LetterType } from './schema/letter';
export { LOCALE_PRESETS, LocalePreset, Manifest, SCHEMA_VERSION } from './schema/manifest';
export {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPlaceDate,
} from './locale/format';
export {
  DEFAULT_LOCALE,
  type LocaleDefaults,
  type ResolvedPreset,
  presetFor,
  presetOf,
} from './locale/presets';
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
  PROFILE_EDIT_ERROR_CODES,
  PROFILE_SECTIONS,
  ProfileChange,
  ProfileEdit,
  ProfileEditError,
  type ProfileEditErrorCode,
  ProfileSection,
  applyProfileEdit,
  emptyProfile,
} from './profile/operations';
export {
  CriteriaReadResult,
  CriteriaRefusal,
  CriteriaSaveResult,
  type CriteriaService,
} from './profile/criteria-service';
export {
  WritingStyleEdit,
  WritingStyleReadResult,
  WritingStyleRefusal,
  WritingStyleSaveResult,
  type WritingStyleService,
} from './profile/writing-style';
export {
  ProfileEditResult,
  ProfileReadResult,
  ProfileRefusal,
  type ProfileService,
  type ProfileTarget,
  createProfileService,
} from './profile/service';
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
export { parseYaml, stringifyYaml, updateYaml } from './yaml';
export {
  type FileIssue,
  type OpenOptions,
  type OpenResult,
  type OpenedFolder,
  openDataFolder,
} from './validation/open-folder';
export {
  type ConflictCopy,
  conflictOriginalOf,
  findConflictCopies,
} from './validation/conflict-copies';
export {
  QuarantineReason,
  type QuarantineEntry,
  type QuarantineResult,
  quarantineFiles,
} from './validation/quarantine';
export { type RecreateResult, recreateManifest } from './validation/recreate-manifest';
export {
  type FixDeps,
  type FixResult,
  type RestoreIssue,
  type RestoreSource,
  type RestoreSourceRef,
  applyFix,
  isRestoreIssue,
  pathRestoreSources,
  restorePath,
  restoreSources,
} from './validation/fixes';
export {
  type ReferenceIssue,
  type RemoveReferenceFix,
  type RestoreFileFix,
  type SetIdFix,
  type VariantRef,
  checkReferences,
} from './validation/references';
export {
  type DataFolderWatcher,
  type WatcherOptions,
  type WatcherUpdate,
  watchDataFolder,
} from './watcher/watcher';
export {
  type FolderPurpose,
  LOCALE_FOR_LANGUAGE,
  type RepairCenter,
  type WorkspaceDeps,
  type WorkspaceSession,
  createWorkspaceSession,
} from './workspace/session';
export {
  ActionResult,
  ForgetOutcome,
  ShowOutcome,
  TakeOverTarget,
  IssueCounts,
  KnownWorkspace,
  OpenFolderState,
  REPAIR_ACTIONS,
  REPAIR_OUTCOMES,
  type RepairAction,
  RepairIssue,
  RepairList,
  type RepairOutcome,
  RepairResult,
  READ_ONLY_ACTIONS,
  RestoreSourceItem,
  RestoreSourceRefSchema,
  RevealHow,
  START_PROBLEMS,
  SessionState,
  type StartProblem,
  SwitchResult,
  UiLanguage,
  VariantRefSchema,
  WorkspaceChange,
} from './workspace/state';
