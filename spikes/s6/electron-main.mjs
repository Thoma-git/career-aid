// Spike S6: run the open path inside Electron's main process (no window), then quit.
//   ../../apps/desktop/node_modules/.bin/electron electron-main.mjs [folder] [runs]
import { app } from 'electron';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { runMany } from './open.mjs';

const [folder = join(homedir(), '.cache/career-aid-spikes/s6/jane-doe-500'), runs = '1'] = process.argv.slice(2).filter((a) => !a.startsWith('-') && !a.endsWith('.mjs'));
// No top-level await on whenReady: in an ESM main entry it blocks the ready event.
void app.whenReady().then(async () => {
  await runMany(folder, Number(runs));
  app.quit();
});
