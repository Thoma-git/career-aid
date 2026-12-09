// Spike S3 (M0.14): what @napi-rs/keyring does on this machine. Throwaway.
//
// Every value written is a dummy; every entry lives under the service `career-aid-spike-s3` and is
// deleted again at the end. Results print as JSON lines and are saved to results/<label>.json.
//
//   node probe.mjs [label]            all checks
//   S3_ONLY=probe node probe.mjs      only the startup-probe candidates, for locked stores
//                                     (S3_EXISTING=<account> also reads an entry that exists)
//   S3_ONLY=seed | cleanup            write / delete the entry `existing` (for S3_EXISTING=existing)
//   S3_ONLY=unpinned node probe.mjs   only the unpinned write, to see Linux's silent fallback
import { mkdirSync, writeFileSync } from 'node:fs'
import { arch, platform, release } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AsyncEntry, Entry, findCredentials, findCredentialsAsync } from '@napi-rs/keyring'

const SERVICE = 'career-aid-spike-s3'
const PINNED = { linux: { store: 'secret-service' } }
const here = dirname(fileURLToPath(import.meta.url))

const results = []

function describeError(error) {
  if (!(error instanceof Error)) return { thrown: String(error) }
  const out = { name: error.name, message: error.message }
  for (const key of Object.keys(error)) out[key] = error[key]
  return out
}

async function check(name, fn) {
  const started = performance.now()
  let row
  try {
    const value = await fn()
    row = { name, ok: true, value }
  } catch (error) {
    row = { name, ok: false, error: describeError(error) }
  }
  row.ms = Math.round((performance.now() - started) * 10) / 10
  results.push(row)
  console.log(JSON.stringify(row))
  return row
}

const pinned = (account) => new Entry(SERVICE, account, PINNED)
const pinnedAsync = (account) => new AsyncEntry(SERVICE, account, PINNED)

async function probeOnly() {
  // The app's startup probe (decision 0003): read a sentinel that never exists.
  // null → the store works; a throw → no store, or locked, or the prompt was cancelled.
  await check('probe: sync get sentinel', () => pinned('__probe__').getPassword())
  await check('probe: async get sentinel', () => pinnedAsync('__probe__').getPassword())
  // An absent item is found by a search, which a locked collection allows. Reading an existing
  // item and writing one need the collection unlocked, so they are what tells "locked" apart.
  if (process.env.S3_EXISTING) {
    await check(`probe: get existing ${process.env.S3_EXISTING}`, () =>
      pinnedAsync(process.env.S3_EXISTING).getPassword().then((v) => (v === null ? null : 'value read')),
    )
  }
  await check('probe: async set sentinel', () => pinnedAsync('__probe__').setPassword('dummy-probe'))
  await check('probe: async get sentinel after set', () => pinnedAsync('__probe__').getPassword())
  await check('probe: async delete sentinel', () => pinnedAsync('__probe__').deleteCredential())
}

async function unpinned() {
  // Without options the Linux binding silently falls back to the kernel keyring (README).
  await check('unpinned: set', () => new Entry(SERVICE, 'unpinned').setPassword('dummy-unpinned'))
  await check('unpinned: pinned entry sees it', () => pinned('unpinned').getPassword())
  await check('unpinned: get', () => new Entry(SERVICE, 'unpinned').getPassword())
  await check('unpinned: delete', () => new Entry(SERVICE, 'unpinned').deleteCredential())
  await check('keyutils pinned: set+get+delete', () => {
    const e = new Entry(SERVICE, 'keyutils', { linux: { store: 'keyutils' } })
    e.setPassword('dummy-keyutils')
    const back = e.getPassword()
    e.deleteCredential()
    return back === 'dummy-keyutils'
  })
}

async function full() {
  await probeOnly()

  // The account names the spec uses (§14): provider, per-profile provider, search source.
  const accounts = ['anthropic', 'p1/anthropic', 'search/tavily', 'p1/search/tavily']
  for (const account of accounts) {
    const value = `dummy-${account}-${Date.now()}`
    await check(`sync set ${account}`, () => pinned(account).setPassword(value))
    await check(`sync get ${account} matches`, () => pinned(account).getPassword() === value)
  }
  await check('accounts are separate', () => pinned('anthropic').getPassword() !== pinned('p1/anthropic').getPassword())

  await check('overwrite', () => {
    pinned('anthropic').setPassword('dummy-second')
    return pinned('anthropic').getPassword() === 'dummy-second'
  })

  const unicode = 'dümmy-ключ-🔑-ß'
  await check('unicode round trip', () => {
    pinned('unicode').setPassword(unicode)
    return pinned('unicode').getPassword() === unicode
  })
  const long = 'x'.repeat(4096)
  await check('4 KB round trip', () => {
    pinned('long').setPassword(long)
    return pinned('long').getPassword() === long
  })
  await check('empty string', () => {
    pinned('empty').setPassword('')
    return JSON.stringify(pinned('empty').getPassword())
  })

  await check('async set/get', async () => {
    await pinnedAsync('async').setPassword('dummy-async')
    return (await pinnedAsync('async').getPassword()) === 'dummy-async'
  })
  await check('async aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    return pinnedAsync('async').getPassword(controller.signal)
  })

  await check('findCredentials (accounts only)', () =>
    findCredentials(SERVICE)
      .map((c) => c.account)
      .sort(),
  )
  await check('findCredentialsAsync count', async () => (await findCredentialsAsync(SERVICE)).length)

  const all = [...accounts, 'unicode', 'long', 'empty', 'async']
  for (const account of all) {
    await check(`delete ${account}`, () => pinned(account).deleteCredential())
  }
  await check('delete absent → false', () => pinned('anthropic').deleteCredential())
  await check('get after delete → null', () => pinned('anthropic').getPassword())
  await check('findCredentials after cleanup', () => findCredentials(SERVICE).length)

  // 20 sequential reads: what the key-injecting fetch would pay per request.
  await check('async get timing ms (median, max)', async () => {
    pinned('timing').setPassword('dummy-timing')
    const times = []
    for (let i = 0; i < 20; i++) {
      const t = performance.now()
      await pinnedAsync('timing').getPassword()
      times.push(performance.now() - t)
    }
    pinned('timing').deleteCredential()
    times.sort((a, b) => a - b)
    const r = (x) => Math.round(x * 10) / 10
    return [r(times[10]), r(times[19])]
  })
  // With the pin and no Secret Service, the constructor itself throws.
  await check('constructor alone (pinned)', () => typeof pinned('ctor'))
}

export async function run(label, runtime) {
  const only = process.env.S3_ONLY
  if (only === 'seed') await check('seed: set existing', () => pinned('existing').setPassword('dummy-existing'))
  else if (only === 'cleanup') {
    for (const account of ['existing', '__probe__', 'x'])
      await check(`cleanup: delete ${account}`, () => pinned(account).deleteCredential())
    await check('cleanup: left over', () => findCredentials(SERVICE).length)
  } else if (only === 'probe') await probeOnly()
  else if (only === 'unpinned') await unpinned()
  else await full()

  const report = {
    label,
    runtime,
    only: only ?? 'full',
    platform: platform(),
    release: release(),
    arch: arch(),
    desktop: process.env.XDG_CURRENT_DESKTOP ?? null,
    date: new Date().toISOString(),
    results,
  }
  const dir = join(here, 'results')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${label}-${runtime}-${report.only}.json`)
  writeFileSync(file, JSON.stringify(report, null, 2))
  console.log(`saved ${file}`)
  return results.every((row) => row.ok)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const label = process.argv[2] ?? 'local'
  await run(label, `node-${process.versions.node}`)
}
