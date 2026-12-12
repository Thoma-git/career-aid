// Privacy guard rules (spec §16, decision 0017): pure checks on one file's
// path and text. The CLI feeds them staged or tracked files.
import { posix } from 'node:path';

type Rule = 'manifest' | 'binary' | 'email' | 'phone' | 'secret';

export interface Finding {
  path: string;
  rule: Rule;
  /** 1-based line of the match, for content rules. */
  line?: number;
  /** What was found, with the value redacted so the guard never echoes it. */
  message: string;
}

const MANIFEST_DIRS = ['examples/', 'tests/fixtures/'];

const BINARY_EXTENSIONS = new Set([
  'pdf',
  'docx',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'heic',
  'bmp',
  'tiff',
  'ico',
  'icns',
]);
const BINARY_DIRS = [
  'examples/',
  'templates/',
  'tests/fixtures/',
  'apps/desktop/public/',
  'apps/desktop/build/',
  'docs/design/',
  'docs/images/',
];

/** Generated files whose content isn't ours to check. */
const SKIP_CONTENT = new Set(['pnpm-lock.yaml']);

/** Public, non-personal addresses the docs need. Reviewed one by one. */
const ALLOWED_EMAILS = new Set(['git@github.com']);
const RESERVED_DOMAINS = ['example.com', 'example.org', 'example.net'];
const RESERVED_TLDS = ['example', 'test', 'invalid', 'localhost'];
/** An "@" followed by a file name (icon@2x.png) isn't an address. Real TLDs (.md is Moldova) stay out. */
const FILE_TLDS = new Set([
  ...BINARY_EXTENSIONS,
  ...['svg', 'js', 'mjs', 'ts', 'tsx', 'css', 'html', 'json', 'yaml', 'yml', 'txt'],
]);
const EMAIL = /[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})/g;

/** UK Ofcom drama range +44 7700 900000–900999 (persona.md). */
const ALLOWED_PHONE = /^447700900\d{3}$/;
const PHONES = [
  // International: +CC then digit groups, 8–15 digits in all.
  /(?<![\w+])\+[1-9]\d{0,2}(?:[ .-]?\(?\d{1,4}\)?){2,6}(?!\w)/g,
  // Swiss national format as people write it: 0xx xxx xx xx.
  /(?<!\d)0[1-9]\d \d{3} \d{2} \d{2}(?!\d)/g,
];

const SECRETS: [string, RegExp][] = [
  ['API key (sk-…: Anthropic, OpenAI, OpenRouter)', /\bsk-[A-Za-z0-9_-]{20,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/g],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/g],
  ['Hugging Face token', /\bhf_[A-Za-z0-9]{30,}/g],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/g],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
];

const UTF8 = new TextDecoder();
const UTF16LE = new TextDecoder('utf-16le');
const UTF16BE = new TextDecoder('utf-16be');

/** Binary formats whose content the text rules can't read: governed by the path rules alone. */
const KNOWN_BINARY = new Set([...BINARY_EXTENSIONS, 'ttf', 'otf', 'woff', 'woff2']);

/**
 * Checks a file as git stores it. UTF-16 text (with a byte-order mark) is decoded first. Any other
 * file with NUL bytes is binary: a known type goes to the path rules alone, and an unknown one
 * (a zip, a database) is blocked, because its content can't be checked.
 */
export function checkBytes(path: string, bytes: Uint8Array): Finding[] {
  const [a, b] = bytes;
  if (a === 0xff && b === 0xfe) return checkFile(path, UTF16LE.decode(bytes));
  if (a === 0xfe && b === 0xff) return checkFile(path, UTF16BE.decode(bytes));
  if (!bytes.includes(0)) return checkFile(path, UTF8.decode(bytes));
  const ext = posix.extname(path).slice(1).toLowerCase();
  if (KNOWN_BINARY.has(ext)) return checkPath(path);
  return [
    ...checkPath(path),
    {
      path,
      rule: 'binary',
      message: 'binary file of a type the guard cannot read (decision 0017)',
    },
  ];
}

export function checkFile(path: string, text: string): Finding[] {
  return [...checkPath(path), ...(SKIP_CONTENT.has(path) ? [] : checkText(path, text))];
}

function checkPath(path: string): Finding[] {
  if (posix.basename(path) === 'career-aid.json' && !underAny(path, MANIFEST_DIRS)) {
    return [
      {
        path,
        rule: 'manifest',
        message: 'data-folder manifest outside examples/ and tests/fixtures/',
      },
    ];
  }
  const ext = posix.extname(path).slice(1).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext) && !underAny(path, BINARY_DIRS)) {
    return [{ path, rule: 'binary', message: `.${ext} file outside the folders spec §16 allows` }];
  }
  return [];
}

function checkText(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  const lineAt = lineFinder(text);
  const add = (rule: Rule, index: number, message: string) => {
    findings.push({ path, rule, line: lineAt(index), message });
  };

  for (const match of text.matchAll(EMAIL)) {
    const [email, domain = ''] = match;
    if (!isAllowedEmail(email, domain.toLowerCase())) {
      add('email', match.index, `email address …@….${tldOf(domain)}`);
    }
  }
  for (const pattern of PHONES) {
    for (const match of text.matchAll(pattern)) {
      const digits = match[0].replace(/\D/g, '');
      if (match[0].startsWith('+') && (digits.length < 8 || digits.length > 15)) continue;
      if (!ALLOWED_PHONE.test(digits))
        add('phone', match.index, `phone number ${match[0].slice(0, 4)}…`);
    }
  }
  for (const [label, pattern] of SECRETS) {
    for (const match of text.matchAll(pattern))
      add('secret', match.index, `${label} ${match[0].slice(0, 6)}…`);
  }
  return findings;
}

function isAllowedEmail(email: string, domain: string): boolean {
  const tld = tldOf(domain);
  return (
    ALLOWED_EMAILS.has(email.toLowerCase()) ||
    FILE_TLDS.has(tld) ||
    RESERVED_TLDS.includes(tld) ||
    RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
  );
}

function underAny(path: string, dirs: string[]): boolean {
  return dirs.some((dir) => path.startsWith(dir));
}

function tldOf(domain: string): string {
  return domain.slice(domain.lastIndexOf('.') + 1);
}

/** 1-based line of a character index; newline offsets are found once per file. */
function lineFinder(text: string): (index: number) => number {
  const newlines: number[] = [];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) newlines.push(i);
  return (index) => {
    let lo = 0;
    let hi = newlines.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((newlines[mid] ?? Infinity) < index) lo = mid + 1;
      else hi = mid;
    }
    return lo + 1;
  };
}
