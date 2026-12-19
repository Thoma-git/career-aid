import { describe, expect, it } from 'vitest';

import { syncServiceOf } from './sync';

describe('syncServiceOf', () => {
  it.each([
    ['/Users/jane/Library/Mobile Documents/com~apple~CloudDocs/career-aid', 'icloud'],
    ['/Users/jane/Library/CloudStorage/iCloudDrive/career-aid', 'icloud'],
    ['C:\\Users\\jane\\iCloudDrive\\career-aid', 'icloud'],
    ['/home/jane/Dropbox/career-aid', 'dropbox'],
    ['C:\\Users\\jane\\Dropbox (Example AG)\\career-aid', 'dropbox'],
    ['/Users/jane/Library/CloudStorage/Dropbox-Personal/career-aid', 'dropbox'],
    ['C:\\Users\\jane\\OneDrive\\Documents\\career-aid', 'onedrive'],
    ['C:\\Users\\jane\\OneDrive - Example AG\\career-aid', 'onedrive'],
    ['/Users/jane/Library/CloudStorage/OneDrive-Personal/career-aid', 'onedrive'],
    [
      '/Users/jane/Library/CloudStorage/GoogleDrive-jane@example.com/My Drive/career-aid',
      'google-drive',
    ],
    ['G:\\My Drive\\career-aid', 'google-drive'],
    ['G:\\Meine Ablage\\career-aid', 'google-drive'],
    ['/home/jane/Google Drive/career-aid', 'google-drive'],
    ['/home/jane/dropbox/career-aid', 'dropbox'],
  ])('finds the service of %s', (path, service) => {
    expect(syncServiceOf(path)).toBe(service);
  });

  it.each([
    '/home/jane/Documents/career-aid',
    '/home/jane/Dropbox-notes/career-aid',
    '/home/jane/my-dropbox/career-aid',
    'C:\\Users\\jane\\Documents\\career-aid',
    '/home/jane/OneDriveBackup/career-aid',
    '/Users/jane/Library/CloudStorage/Box-Box/career-aid',
  ])('finds no service for %s', (path) => {
    expect(syncServiceOf(path)).toBeNull();
  });

  it('counts a folder under a OneDrive root from the environment, whatever its name', () => {
    const roots = ['D:\\Sync\\Work Files'];
    expect(syncServiceOf('D:\\Sync\\Work Files\\career-aid', roots)).toBe('onedrive');
    expect(syncServiceOf('d:\\sync\\work files', roots)).toBe('onedrive');
    expect(syncServiceOf('D:\\Sync\\Work Files 2\\career-aid', roots)).toBeNull();
  });
});
