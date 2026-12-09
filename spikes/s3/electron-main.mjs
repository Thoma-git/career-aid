// Spike S3: the same probe inside Electron's main process (no window). Throwaway.
//   pnpm probe:electron [label]
import { app } from 'electron'
import { run } from './probe.mjs'

app.whenReady().then(async () => {
  const label = process.argv.find((arg, i) => i > 1 && !arg.startsWith('-')) ?? 'local'
  await run(label, `electron-${process.versions.electron}`)
  app.quit()
})
