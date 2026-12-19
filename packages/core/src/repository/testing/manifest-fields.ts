// The manifest fields a person chooses, for tests that create or recreate a data folder.
import { DEFAULT_THEME_ID } from '../../schema/cv';
import type { ManifestFields } from '../create';

export const SAMPLE_MANIFEST_FIELDS: ManifestFields = {
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: DEFAULT_THEME_ID,
};
