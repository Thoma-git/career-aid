// Test helpers for other packages (`@career-aid/core/testing`). Not part of the app bundle.
export { describeDataFolderContract } from './platform/testing/data-folder-contract';
export { describeGitRepoContract } from './platform/testing/git-repo-contract';
export { type WatchHarness, describeWatchContract } from './platform/testing/watch-contract';
export { S6_SCALE, type ScaleCounts, writeScaleFolder } from './data-index/testing/scale-folder';
export { expectWithinBudget } from './data-index/testing/time-budget';
export { sampleValue } from './schema/testing/sample';
export { readReason } from './validation/testing/helpers';
export { SAMPLE_MANIFEST_FIELDS } from './repository/testing/manifest-fields';
