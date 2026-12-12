import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { checkBytes, checkFile } from './rules.ts';

// Personal-looking values and keys are assembled at run time, so this file
// never contains one literally and passes the guard it tests.
const at = (local: string, domain: string) => `${local}@${domain}`;
const tel = (...groups: string[]) => groups.join(' ');
const fakeKey = (prefix: string, body = 'A1b2C3d4E5f6G7h8J9k0L1m2N3p4Q5r6S7t8U9v0') =>
  prefix + body;

const rules = (path: string, text = '') => checkFile(path, text).map((f) => f.rule);

describe('data-folder manifest', () => {
  it('is allowed in examples/ and tests/fixtures/', () => {
    expect(rules('examples/jane-doe/career-aid.json')).toEqual([]);
    expect(rules('tests/fixtures/stale-lock/career-aid.json')).toEqual([]);
  });

  it('is blocked anywhere else', () => {
    expect(rules('career-aid.json')).toEqual(['manifest']);
    expect(rules('my-data/career-aid.json')).toEqual(['manifest']);
    expect(rules('docs/examples/jane-doe/career-aid.json')).toEqual(['manifest']);
  });
});

describe('documents and images', () => {
  // Copied from spec §16 on purpose: an independent check of the lists in rules.ts.
  const extensions = [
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
  ];
  const allowed = [
    'examples/',
    'templates/',
    'tests/fixtures/',
    'apps/desktop/public/',
    'apps/desktop/build/',
    'docs/design/',
    'docs/images/',
  ];

  it('is allowed under the folders spec §16 names', () => {
    fc.assert(
      fc.property(fc.constantFrom(...allowed), fc.constantFrom(...extensions), (dir, ext) => {
        expect(rules(`${dir}sub/file.${ext}`)).toEqual([]);
      }),
    );
  });

  it('is blocked anywhere else, whatever the case of the extension', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('', 'docs/', 'packages/core/src/', 'apps/desktop/src/', 'my-cv/'),
        fc.constantFrom(...extensions),
        fc.boolean(),
        (dir, ext, upper) => {
          expect(rules(`${dir}file.${upper ? ext.toUpperCase() : ext}`)).toEqual(['binary']);
        },
      ),
    );
  });

  it('leaves SVG to the content checks', () => {
    expect(rules('apps/desktop/src/renderer/logo.svg', '<svg/>')).toEqual([]);
  });
});

describe('email addresses', () => {
  it('allows reserved domains and the reviewed allowlist', () => {
    const ok = [
      at('jane.doe', 'example.com'),
      at('hr', 'quellwerk.example.com'),
      at('a', 'example.org'),
      at('a', 'example.net'),
      at('a', 'shop.example'),
      at('a', 'mail.test'),
      at('a', 'x.invalid'),
      at('a', 'host.localhost'),
      at('git', 'github.com'),
    ];
    for (const email of ok) expect(rules('docs/a.md', `Write to ${email}.`)).toEqual([]);
  });

  it('reports the line of each finding', () => {
    const text = `a\n\nb ${at('x', 'gmail.com')}\nc\n${at('y', 'gmail.com')}`;
    expect(checkFile('a.md', text).map((f) => f.line)).toEqual([3, 5]);
  });

  it('blocks any other address and reports its line', () => {
    const text = `line one\ncontact: ${at('jane', 'gmail.com')}\n`;
    const [finding] = checkFile('README.md', text);
    expect(finding).toMatchObject({ rule: 'email', line: 2 });
  });

  it('blocks look-alikes of the reserved domains', () => {
    for (const domain of ['example.com.evil.ch', 'notexample.com', 'example.co']) {
      expect(rules('a.md', at('x', domain))).toEqual(['email']);
    }
  });

  it('ignores file names with an @ such as icon@2x.png', () => {
    expect(rules('a.css', 'background: url(icon@2x.png);')).toEqual([]);
  });

  it('never prints the address, not even its domain', () => {
    const email = at('jane.private', 'janesurname.ch');
    const [finding] = checkFile('a.md', email);
    expect(finding?.message).not.toContain('jane.private');
    expect(finding?.message).not.toContain('janesurname');
  });

  it('blocks addresses whose domain ends like a file extension but is a real TLD', () => {
    expect(rules('a.md', at('someone', 'company.md'))).toEqual(['email']);
  });
});

describe('phone numbers', () => {
  it('allows the UK drama range in any spacing', () => {
    for (const phone of ['+44 7700 900461', '+447700900000', '+44-7700-900999']) {
      expect(rules('a.md', phone)).toEqual([]);
    }
  });

  it('blocks international numbers outside it', () => {
    for (const phone of [
      tel('+41', '79', '123', '45', '67'),
      tel('+41', '791234567').replace(' ', ''),
      tel('+49', '30', '1234567'),
      tel('+44', '7700', '901000'),
    ]) {
      expect(rules('a.md', `call ${phone}`)).toEqual(['phone']);
    }
  });

  it('blocks Swiss numbers written the national way', () => {
    expect(rules('a.md', `Tel. ${tel('079', '123', '45', '67')}`)).toEqual(['phone']);
  });

  it('ignores digit runs that are not phone numbers', () => {
    for (const text of [
      'M 004.803.401 L 2',
      'version 1.2.3',
      'id 0791234567',
      '+20 %',
      'a+b 12345678',
    ]) {
      expect(rules('a.js', text)).toEqual([]);
    }
  });
});

describe('secrets', () => {
  it.each([
    ['Anthropic', fakeKey(['sk', 'ant', 'api03-'].join('-'))],
    ['OpenAI', fakeKey(['sk', 'proj-'].join('-'))],
    ['OpenRouter', fakeKey(['sk', 'or', 'v1-'].join('-'), 'a'.repeat(64))],
    ['Google', fakeKey('AI' + 'za', 'SyA1b2C3d4E5f6G7h8J9k0L1m2N3p4Q5r6S')],
    ['GitHub', fakeKey('gh' + 'p_')],
    ['Hugging Face', fakeKey('h' + 'f_')],
    ['AWS', 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP'],
    ['Slack', fakeKey('xo' + 'xb-', '1234567890-abcdef')],
    ['private key', '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----'],
  ])('blocks a %s key', (_name, key) => {
    expect(rules('packages/ai/src/config.ts', `const key = "${key}";`)).toEqual(['secret']);
  });

  it('never prints the key', () => {
    const key = fakeKey(['sk', 'ant', 'api03-'].join('-'));
    const [finding] = checkFile('a.ts', key);
    expect(finding?.message).not.toContain(key.slice(10));
  });

  it('leaves ordinary identifiers alone', () => {
    expect(rules('a.ts', 'const task-list = "ask-anything"; skip-tests')).toEqual([]);
  });
});

describe('files skipped by the content checks', () => {
  it('skips the lockfile', () => {
    expect(rules('pnpm-lock.yaml', at('someone', 'gmail.com'))).toEqual([]);
  });
});

describe('checkBytes', () => {
  const key = ['sk', 'ant', 'api03'].join('-') + '-' + 'A1b2C3d4E5'.repeat(4);
  const rules = (path: string, bytes: Uint8Array) => checkBytes(path, bytes).map((f) => f.rule);

  it('checks UTF-8 text', () => {
    expect(rules('notes.txt', Buffer.from(`key ${key}\n`))).toEqual(['secret']);
  });

  it('checks UTF-16 text that starts with a byte-order mark', () => {
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`key ${key}\n`, 'utf16le')]);
    const be = Buffer.from(le);
    be.swap16();
    expect(rules('notes.txt', le)).toEqual(['secret']);
    expect(rules('notes.csv', be)).toEqual(['secret']);
  });

  it('blocks other files with NUL bytes, such as a zip or a database', () => {
    expect(rules('backup.zip', Buffer.from('PK\x03\x04\0\0data'))).toEqual(['binary']);
    expect(rules('notes.txt', Buffer.from(`\0${key}`))).toEqual(['binary']);
  });

  it('leaves known binary types to the path rules', () => {
    expect(rules('docs/design/a.png', Buffer.from('\x89PNG\0\0'))).toEqual([]);
    expect(rules('docs/design/templates/fonts/Inter.ttf', Buffer.from('\0\x01\0\0'))).toEqual([]);
    expect(rules('docs/a.pdf', Buffer.from('%PDF\0'))).toEqual(['binary']);
  });
});
