#!/usr/bin/env node
// Builds design-sheet.html from tokens.json and checks the tokens (roadmap D.4).
//
//   node docs/design/build-design-sheet.mjs          check, then write design-sheet.html, mockups/tokens.css
//                                                    and the app's theme (apps/desktop/src/renderer/src/styles/tokens.css)
//   node docs/design/build-design-sheet.mjs --check  check only, write nothing
//   node docs/design/build-design-sheet.mjs --sync   fill colour "components" from "hex" in tokens.json first
//
// Checks: light and dark hold the same keys; aliases resolve inside their own theme;
// colour components match hex; every listed text pair reaches 4.5:1 and every graphic
// pair 3:1 (WCAG 2.2 AA); every surface pair (a component fill on the surface it sits on) 1.15:1; the pressed overlay,
// laid over each button fill (tinted ones too: destructive, dark outline), stands apart from the rest fill and keeps the label readable; passed and failed graphics differ in lightness for normal,
// protan and deutan vision; workspace stripe colours differ clearly from each other.
// Any failure exits with code 1 and leaves design-sheet.html and mockups/tokens.css untouched.
// No dependencies: Node 22 or later.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tokensPath = join(here, 'tokens.json');
const sheetPath = join(here, 'design-sheet.html');
const mockupCssPath = join(here, 'mockups', 'tokens.css');
const appStylesDir = join(here, '..', '..', 'apps', 'desktop', 'src', 'renderer', 'src', 'styles');
const appCssPath = join(appStylesDir, 'tokens.css');
const appNamesPath = join(appStylesDir, 'theme-names.json');
const args = new Set(process.argv.slice(2));

const THEMES = ['light', 'dark'];
const TEXT = 4.5;
const GRAPHIC = 3;
// Component fills against the surface they sit on (roadmap M1.0a). WCAG sets no number for this, as the
// label identifies the button; 1.15:1 keeps a filled button visible without turning it heavy grey.
const SURFACE = 1.15;
const MIN_RATIO = { text: TEXT, graphic: GRAPHIC, surface: SURFACE };
const MIN_LIGHTNESS_GAP = 10; // CIELAB L*, passed vs failed graphics
const MIN_STRIPE_DELTA_E = 20; // CIELAB ΔE76 between any two workspace stripes

// ---------------------------------------------------------------- tokens

const tokens = JSON.parse(readFileSync(tokensPath, 'utf8'));
const errors = [];

const isToken = (node) => node && typeof node === 'object' && '$value' in node;

function walk(node, path, visit) {
  if (isToken(node)) return visit(node, path);
  for (const [key, child] of Object.entries(node)) {
    if (!key.startsWith('$') && child && typeof child === 'object') walk(child, [...path, key], visit);
  }
}

function get(path) {
  let node = tokens;
  for (const key of path.split('.')) {
    node = node?.[key];
    if (node === undefined) return undefined;
  }
  return node;
}

function resolve(path, seen = []) {
  if (seen.includes(path)) throw new Error(`alias loop: ${[...seen, path].join(' → ')}`);
  const token = get(path);
  if (!isToken(token)) throw new Error(`no token at ${path}`);
  const value = token.$value;
  if (typeof value === 'string' && /^\{[^}]+\}$/.test(value)) return resolve(value.slice(1, -1), [...seen, path]);
  return { token, value };
}

const hexToComponents = (hex) => [1, 3, 5].map((i) => +(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4));

if (args.has('--sync')) {
  walk(tokens, [], (token) => {
    if (token.$type === 'color' && typeof token.$value === 'object') token.$value.components = hexToComponents(token.$value.hex);
    if (token.$type === 'shadow') for (const layer of token.$value) layer.color.components = hexToComponents(layer.color.hex);
  });
  writeFileSync(tokensPath, JSON.stringify(tokens, null, 2) + '\n');
  console.log('tokens.json: colour components synced from hex');
}

// Structure: same keys in both themes, aliases stay in their own theme, components match hex.
const keysOf = (theme) => {
  const keys = [];
  walk(tokens[theme], [], (_, path) => keys.push(path.join('.')));
  return keys.sort();
};
const [lightKeys, darkKeys] = THEMES.map(keysOf);
for (const key of lightKeys) if (!darkKeys.includes(key)) errors.push(`dark is missing ${key}`);
for (const key of darkKeys) if (!lightKeys.includes(key)) errors.push(`light is missing ${key}`);

function checkColourValue(value, where) {
  if (!/^#[0-9a-f]{6}$/.test(value.hex ?? '')) return errors.push(`${where}: hex must be #rrggbb in lower case`);
  const expected = hexToComponents(value.hex);
  if (value.colorSpace !== 'srgb' || !expected.every((c, i) => Math.abs(c - (value.components?.[i] ?? -1)) < 0.0006)) {
    errors.push(`${where}: components don't match hex ${value.hex} (run with --sync)`);
  }
}
walk(tokens, [], (token, path) => {
  const where = path.join('.');
  if (typeof token.$value === 'string' && token.$value.startsWith('{')) {
    const target = token.$value.slice(1, -1);
    if (THEMES.includes(path[0]) && !target.startsWith(`${path[0]}.`)) errors.push(`${where} points outside its theme: ${target}`);
    try { resolve(where); } catch (e) { errors.push(`${where}: ${e.message}`); }
  } else if (token.$type === 'color') checkColourValue(token.$value, where);
  else if (token.$type === 'shadow') token.$value.forEach((layer, i) => checkColourValue(layer.color, `${where}[${i}]`));
});

// ---------------------------------------------------------------- colour maths

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function rgbOf(path) {
  const { value } = resolve(path);
  const rgb = hexToComponents(value.hex);
  return { rgb, alpha: value.alpha ?? 1, hex: value.hex };
}

// A transparent colour laid over an opaque one, as the browser draws it ("top over base" in a pair).
const toHex = (rgb) => '#' + rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
// A spec is one colour or a stack, top first: "extra.pressed-overlay over ui.destructive/10 over ui.card".
// A "/NN" suffix scales the colour's alpha to NN %, as a Tailwind opacity modifier does. Each layer is
// rounded to 8 bits per channel, as the browser draws it. A stack whose bottom is transparent is returned
// as that bottom colour, so the pair check reports it.
function colourOf(theme, rel) {
  const [name, pct] = rel.split('/');
  const c = rgbOf(`${theme}.color.${name}`);
  return pct === undefined ? c : { ...c, alpha: c.alpha * (Number(pct) / 100) };
}
function layered(theme, spec) {
  const layers = spec.split(' over ').map((rel) => colourOf(theme, rel));
  let base = layers.pop();
  if (!layers.length) return base;
  if (base.alpha < 1) return base;
  for (const top of layers.reverse()) {
    const hex = toHex(top.rgb.map((c, i) => c * top.alpha + base.rgb[i] * (1 - top.alpha)));
    base = { rgb: hexToComponents(hex), alpha: 1, hex };
  }
  return base;
}

const luminance = ([r, g, b]) => 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function labOf(rgb) {
  const [r, g, b] = rgb.map(srgbToLinear);
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ];
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = xyz.map(f);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const deltaE = (a, b) => Math.hypot(...labOf(a).map((v, i) => v - labOf(b)[i]));

// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
const CVD = {
  normal: null,
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
function simulate(rgb, matrix) {
  if (!matrix) return rgb;
  const lin = rgb.map(srgbToLinear);
  return matrix.map((row) => linearToSrgb(clamp01(row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2])));
}

// ---------------------------------------------------------------- checks

// [foreground, background, kind, what it is] — paths are relative to "<theme>.color."
const PAIRS = [
  ['ui.foreground', 'ui.background', 'text', 'Body text on page'],
  ['ui.foreground', 'ui.card', 'text', 'Body text on card'],
  ['ui.foreground', 'ui.popover', 'text', 'Body text on popover'],
  ['ui.foreground', 'ui.sidebar', 'text', 'Text on sidebar'],
  ['ui.foreground', 'ui.muted', 'text', 'Text on muted fill'],
  ['ui.foreground', 'ui.accent', 'text', 'Text on hovered row'],
  ['ui.muted-foreground', 'ui.background', 'text', 'Muted text on page'],
  ['ui.muted-foreground', 'ui.card', 'text', 'Muted text on card'],
  ['ui.muted-foreground', 'ui.popover', 'text', 'Muted text on popover'],
  ['ui.muted-foreground', 'ui.sidebar', 'text', 'Muted text on sidebar'],
  ['ui.muted-foreground', 'ui.muted', 'text', 'Muted text on muted fill'],
  ['extra.foreground-secondary', 'ui.background', 'text', 'Secondary text on page'],
  ['extra.foreground-secondary', 'ui.card', 'text', 'Secondary text on card'],
  ['extra.foreground-secondary', 'ui.sidebar', 'text', 'Secondary text on sidebar'],
  ['ui.sidebar-foreground', 'ui.sidebar', 'text', 'Nav link'],
  ['ui.sidebar-foreground', 'ui.sidebar-accent', 'text', 'Nav link, active item'],
  ['ui.primary', 'ui.background', 'text', 'Link on page'],
  ['ui.primary', 'ui.card', 'text', 'Link on card'],
  ['ui.primary', 'ui.popover', 'text', 'Link on popover'],
  ['ui.primary-foreground', 'ui.primary', 'text', 'Primary button label'],
  // shadcn's solid-destructive pair; our button draws a tint (buttonPairs), so nothing uses it today.
  ['ui.destructive-foreground', 'ui.destructive', 'text', 'Label on a solid destructive fill'],
  ['feedback.deadline', 'ui.card', 'text', 'Deadline text on card'],
  ['rounds.unknown.icon', 'rounds.unknown.fill', 'text', 'RoundsChain "?"'],
  ...['neutral', 'info', 'positive', 'warning', 'danger'].flatMap((t) => [
    [`tone.${t}.fg`, `tone.${t}.bg`, 'text', `${t} pill`],
    [`tone.${t}.fg`, 'ui.card', 'text', `${t} text on card`],
    [`tone.${t}.solid`, 'ui.card', 'graphic', `${t} graphic on card`],
    [`tone.${t}.on-solid`, `tone.${t}.solid`, 'graphic', `Icon on ${t} fill`],
  ]),
  ['ui.ring', 'ui.background', 'graphic', 'Focus ring on page'],
  ['ui.ring', 'ui.card', 'graphic', 'Focus ring on card'],
  ['ui.ring', 'ui.popover', 'graphic', 'Focus ring on popover'],
  ['ui.ring', 'ui.sidebar', 'graphic', 'Focus ring on sidebar'],
  ['ui.input', 'ui.card', 'graphic', 'Field border on card'],
  ['ui.input', 'ui.background', 'graphic', 'Field border on page'],
  ['ui.input', 'ui.popover', 'graphic', 'Field border on popover'],
  ['extra.placeholder', 'ui.card', 'graphic', 'Planned / unknown graphic on card'],
  ['salary.range', 'salary.track', 'graphic', 'Salary range on track'],
  ['salary.median', 'salary.range', 'graphic', 'Salary median on range'],
  ['salary.median', 'ui.card', 'graphic', 'Salary median on card'],
  ['salary.floor', 'ui.card', 'graphic', 'Salary floor on card'],
  ['ui.secondary-foreground', 'ui.secondary', 'text', 'Secondary button label'],
  // Every component fill against every surface it can sit on. muted is the ghost and outline hover
  // (styles/app.css gives it full strength in dark too), accent the hovered row and menu highlight.
  ...[
    ['ui.secondary', 'Secondary button'],
    ['ui.muted', 'Hovered ghost button'],
    ['ui.accent', 'Hovered row or menu item'],
  ].flatMap(([fill, name]) => [
    [fill, 'ui.background', 'surface', `${name} on page`],
    [fill, 'ui.card', 'surface', `${name} on card`],
    [fill, 'ui.popover', 'surface', `${name} in dialog or popover`],
  ]),
  // Pressed (M1.0b): the overlay over each button's fill against that fill and under its label.
  // A ghost button is pressed while hovered (muted) or, from the keyboard, straight on its surface.
  ...[
    ['ui.primary', 'ui.primary-foreground', 'Primary button'],
    ['ui.secondary', 'ui.secondary-foreground', 'Secondary button'],
    ['ui.muted', 'ui.foreground', 'Hovered ghost button'],
    ['ui.background', 'ui.foreground', 'Ghost button on page'],
    ['ui.card', 'ui.foreground', 'Ghost button on card'],
  ].flatMap(([fill, label, name]) => [
    [`extra.pressed-overlay over ${fill}`, fill, 'surface', `${name}, pressed vs rest`],
    [label, `extra.pressed-overlay over ${fill}`, 'text', `${name} label, pressed`],
  ]),
];

// The surfaces a button sits on. The dialog footer has the popover's colour: styles/app.css drops the
// generated `bg-muted/50` band (M1.0c), on which no hover fill could reach the surface minimum in dark.
const SURFACES = [
  ['ui.background', 'on page'],
  ['ui.card', 'on card'],
  ['ui.popover', 'in dialog or popover'],
];

// Fills that components/ui/button.tsx draws as a tint over the surface, so they differ by theme. The
// opacities copy its classes; button-tints.test.ts fails if the generated file changes them. In dark the
// destructive tint is extra.destructive-tint (tone.danger.solid) and the label ui.destructive (styles/app.css, M1.0c):
// a light label on a tint of itself can't keep 4.5:1 once the pressed overlay lightens it. In light the
// generated `bg-destructive/10` stays, so the check measures ui.destructive there.
const TINTS = {
  light: { destructive: ['ui.destructive', 10, 20], outline: null },
  dark: { destructive: ['extra.destructive-tint', 20, 30], outline: [30, 50] },
};

function buttonPairs(theme) {
  const [tint, rest, hover] = TINTS[theme].destructive;
  const outline = TINTS[theme].outline;
  return SURFACES.flatMap(([surface, where]) => {
    const dRest = `${tint}/${rest} over ${surface}`;
    const dHover = `${tint}/${hover} over ${surface}`;
    // Pressed from the keyboard sits on the rest fill, pressed with the mouse on the hovered one.
    const destructive = [
      [dRest, 'Destructive button'],
      [dHover, 'Hovered destructive button'],
      [`extra.pressed-overlay over ${dRest}`, 'Destructive button, pressed from the keyboard,'],
      [`extra.pressed-overlay over ${dHover}`, 'Destructive button, pressed,'],
    ];
    // Light outline: bg-background with a ui.border edge, muted on hover (its pressed and label pairs are
    // the hovered ghost's in PAIRS). Dark: input tints under a ui.foreground label, ui.input edge (graphic
    // pairs in PAIRS). A hovered light outline's edge blends into its fill; the fill stands out from the
    // surface on its own, so only the edge at rest is checked (M1.0c).
    const oRest = outline && `ui.input/${outline[0]} over ${surface}`;
    const oHover = outline && `ui.input/${outline[1]} over ${surface}`;
    const outlinePairs = outline
      ? [
          [oRest, surface, 'surface', `Outline button ${where}`],
          [oHover, surface, 'surface', `Hovered outline button ${where}`],
          ...[[oRest, 'from the keyboard, vs rest'], [oHover, 'vs hovered']].flatMap(([fill, how]) => [
            [`extra.pressed-overlay over ${fill}`, fill, 'surface', `Outline button ${where}, pressed ${how}`],
            ['ui.foreground', `extra.pressed-overlay over ${fill}`, 'text', `Outline button label ${where}, pressed ${how}`],
          ]),
          ...[oRest, oHover].map((fill) => ['ui.foreground', fill, 'text', `Outline button label ${where}`]),
        ]
      : [
          ['ui.muted', surface, 'surface', `Hovered outline button ${where}`],
          ['ui.border', surface, 'surface', `Outline button edge ${where}`],
        ];
    return [
      ...destructive.map(([fill, name]) => [fill, surface, 'surface', `${name} ${where}`]),
      ...destructive.map(([fill, name]) => ['ui.destructive', fill, 'text', `${name} label ${where}`]),
      [`extra.pressed-overlay over ${dRest}`, dRest, 'surface', `Destructive button ${where}, pressed vs rest`],
      [`extra.pressed-overlay over ${dHover}`, dHover, 'surface', `Destructive button ${where}, pressed vs hovered`],
      ...outlinePairs,
    ];
  });
}

function badgePairs(theme) {
  const pairs = [];
  for (const group of ['fit', 'readiness', 'status', 'filter', 'coverage', 'checklist', 'diff', 'feedback']) {
    for (const [name, node] of Object.entries(tokens[theme].color[group])) {
      if (!name.startsWith('$') && !isToken(node) && node.fg && node.bg) pairs.push([`${group}.${name}.fg`, `${group}.${name}.bg`, 'text', `${group} · ${name}`]);
    }
  }
  for (const [name, node] of Object.entries(tokens[theme].color.rounds)) {
    if (name.startsWith('$') || isToken(node)) continue;
    pairs.push([`rounds.${name}.border`, 'ui.card', 'graphic', `Node ${name}: outline on card`]);
    if (name !== 'unknown') pairs.push([`rounds.${name}.icon`, `rounds.${name}.fill`, 'graphic', `Node ${name}: icon on fill`]);
  }
  for (const name of Object.keys(tokens[theme].color.workspace).filter((k) => !k.startsWith('$'))) {
    pairs.push([`workspace.${name}`, 'ui.sidebar', 'graphic', `Stripe ${name} on sidebar`]);
    pairs.push([`workspace.${name}`, 'ui.card', 'graphic', `Stripe ${name} on card`]);
  }
  return pairs;
}

const contrastRows = [];
const cvdRows = [];
const stripeRows = [];
if (!errors.length) {
  for (const theme of THEMES) {
    const p = (rel) => `${theme}.color.${rel}`;
    for (const [fg, bg, kind, label] of [...PAIRS, ...buttonPairs(theme), ...badgePairs(theme)]) {
      const f = layered(theme, fg);
      const b = layered(theme, bg);
      if (f.alpha < 1 || b.alpha < 1) { errors.push(`${theme}: pair ${fg} / ${bg} uses a transparent colour`); continue; }
      const ratio = contrast(f.rgb, b.rgb);
      const min = MIN_RATIO[kind];
      const ok = ratio >= min;
      contrastRows.push({ theme, fg, bg, fgHex: f.hex, bgHex: b.hex, kind, label, ratio, min, ok });
      if (!ok) errors.push(`${theme}: ${label} (${fg} ${f.hex} on ${bg} ${b.hex}) is ${ratio.toFixed(2)}:1, needs ${min}:1`);
    }
    for (const [a, b, label] of [
      ['rounds.passed.fill', 'rounds.failed.fill', 'Passed vs failed node'],
      ['tone.positive.solid', 'tone.danger.solid', 'Positive vs danger graphic'],
    ]) {
      for (const [vision, matrix] of Object.entries(CVD)) {
        const la = labOf(simulate(rgbOf(p(a)).rgb, matrix))[0];
        const lb = labOf(simulate(rgbOf(p(b)).rgb, matrix))[0];
        const gap = Math.abs(la - lb);
        const ok = gap >= MIN_LIGHTNESS_GAP;
        cvdRows.push({ theme, label, vision, la, lb, gap, ok });
        if (!ok) errors.push(`${theme}: ${label} under ${vision} vision differs by L* ${gap.toFixed(1)}, needs ${MIN_LIGHTNESS_GAP}`);
      }
    }
    const stripes = Object.keys(tokens[theme].color.workspace).filter((k) => !k.startsWith('$'));
    for (const [i, a] of stripes.entries()) {
      for (const b of stripes.slice(i + 1)) {
        const d = deltaE(rgbOf(p(`workspace.${a}`)).rgb, rgbOf(p(`workspace.${b}`)).rgb);
        const ok = d >= MIN_STRIPE_DELTA_E;
        stripeRows.push({ theme, a, b, d, ok });
        if (!ok) errors.push(`${theme}: workspace stripes ${a} and ${b} differ by ΔE ${d.toFixed(1)}, needs ${MIN_STRIPE_DELTA_E}`);
      }
    }
  }
}

if (errors.length) {
  console.error(`design tokens: ${errors.length} problem(s)\n` + errors.map((e) => `  ✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log(`design tokens OK: ${contrastRows.length} contrast pairs, ${cvdRows.length} colour-vision checks, ${stripeRows.length} stripe pairs`);
if (args.has('--check')) process.exit(0);

// ---------------------------------------------------------------- page

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const cssVar = (rel) => `--${rel.replace(/\./g, '-')}`;
const v = (rel) => `var(${cssVar(rel)})`;
const fmtValue = (value) => (typeof value === 'object' && 'unit' in value ? `${value.value}${value.unit === 'px' ? ' px' : value.unit}` : JSON.stringify(value));

// Serialisers shared by the mock-up CSS and the app theme, so both print a token the same way.
const rgb = (hex, alpha) => `rgb(${hexToComponents(hex).map((c) => Math.round(c * 255)).join(' ')} / ${alpha})`;
const cssColour = (value) => (value.alpha !== undefined ? rgb(value.hex, value.alpha) : value.hex);
const cssShadow = (token) => token.$value
  .map((l) => `${l.offsetX.value}px ${l.offsetY.value}px ${l.blur.value}px ${l.spread.value}px ${rgb(l.color.hex, l.color.alpha ?? 1)}`)
  .join(', ');
const shadowNames = (theme) => Object.keys(tokens[theme].shadow).filter((n) => !n.startsWith('$'));
const dimLines = (group, name = (path) => cssVar([group, ...path].join('.'))) => {
  const lines = [];
  walk(tokens[group], [], (token, path) => lines.push(`${name(path)}: ${token.$value.value}${token.$value.unit};`));
  return lines;
};
const fontSans = () => get('font.family.sans').$value.map((f) => (f.includes('-') ? f : `"${f}"`)).join(', ');
const fontMono = () => get('font.family.mono').$value.join(', ');
const block = (lines) => lines.map((l) => `  ${l}`).join('\n');

function themeCss(theme) {
  const lines = [];
  walk(tokens[theme].color, [], (_, path) => {
    lines.push(`${cssVar(path.join('.'))}: ${cssColour(resolve(`${theme}.color.${path.join('.')}`).value)};`);
  });
  for (const name of shadowNames(theme)) lines.push(`--shadow-${name}: ${cssShadow(tokens[theme].shadow[name])};`);
  return lines.join(' ');
}

const px = (path) => `${get(path).$value.value}px`;
const ms = (path) => `${get(path).$value.value}ms`;
const easing = `cubic-bezier(${get('easing.standard').$value.join(', ')})`;
const typeCss = (name) => {
  const t = get(`typography.${name}`).$value;
  return `font-size:${t.fontSize.value}px;line-height:${t.lineHeight};font-weight:${t.fontWeight};letter-spacing:${t.letterSpacing.value}em`;
};
const descOf = (path) => get(path)?.$description ?? '';
const hexOf = (theme, rel) => resolve(`${theme}.color.${rel}`).value.hex;
const aliasOf = (theme, rel) => {
  const raw = get(`${theme}.color.${rel}`).$value;
  return typeof raw === 'string' ? raw.slice(1, -1).replace(`${theme}.color.`, '→ ') : '';
};

// Components drawn with tokens only. `t` = theme name (for hex labels).
const pill = (group, name, text) =>
  `<span class="pill" style="color:${v(`${group}.${name}.fg`)};background:${v(`${group}.${name}.bg`)};border-color:${v(`${group}.${name}.border`)}">${text}</span>`;

const ICON = {
  passed: '<path d="M6 10.5l2.6 2.5L14 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  failed: '<path d="M7 7l6 6M13 7l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  current: '<circle class="pulse" cx="10" cy="10" r="3.5" fill="currentColor"/>',
  planned: '',
  unknown: '<text x="10" y="14.2" text-anchor="middle" font-size="11" font-weight="600" fill="currentColor">?</text>',
  cancelled: '<path d="M4 16L16 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
function node(state, label, size = 'full') {
  const dashed = state === 'unknown' ? ' stroke-dasharray="3 2.4"' : '';
  if (size === 'mini') {
    return `<svg class="node mini" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="${v(`rounds.${state}.fill`)}" stroke="${v(`rounds.${state}.border`)}" stroke-width="4"${dashed}/></svg>`;
  }
  return `<span class="step"><svg class="node" viewBox="0 0 20 20" aria-hidden="true" style="color:${v(`rounds.${state}.icon`)}"><circle cx="10" cy="10" r="9" fill="${v(`rounds.${state}.fill`)}" stroke="${v(`rounds.${state}.border`)}" stroke-width="2"${dashed}/>${ICON[state]}</svg><span class="step-label${state === 'cancelled' ? ' struck' : ''}">${label}</span></span>`;
}
const chain = (steps, name, size = 'full') => {
  const sep = `<span class="link ${size}" aria-hidden="true"></span>`;
  return `<div class="chain ${size}" role="img" aria-label="${esc(name)}">${steps.map(([s, l]) => node(s, l, size)).join(sep)}</div>`;
};

const STATUS_LABELS = { interested: 'Interested', preparing: 'Preparing', submitted: 'Submitted', 'in-process': 'In process', offer: 'Offer', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn', ghosted: 'Ghosted', closed: 'Closed' };
const SETS = [
  ['fit', 'Fit label', [['strong', 'Strong · 82'], ['good', 'Good · 68'], ['partial', 'Partial · 51'], ['weak', 'Weak · 32']]],
  ['readiness', 'Readiness', [['not-reviewed', 'Not reviewed'], ['needs-work', 'Needs work'], ['approved', 'Ready'], ['edited-after-approval', 'Edited after approval']]],
  ['status', 'Application status', Object.entries(STATUS_LABELS)],
  ['filter', 'Hard filter', [['pass', '✓ Workload'], ['fail', '✗ Language: French C1'], ['unknown', '? Commute']]],
  ['coverage', 'Requirement coverage', [['covered', 'Covered'], ['partly', 'Partly'], ['not-covered', 'Not covered']]],
  ['checklist', 'Checklist item', [['missing', 'Missing'], ['available', 'Available'], ['needs-update', 'Needs update'], ['ready', 'Ready'], ['not-applicable', 'Not needed']]],
  ['diff', 'Diff', [['added', '+ statistics coursework'], ['removed', '− Excel reporting']]],
  ['feedback', 'Feedback', [['dismiss', 'Dismissed · Commute'], ['success', 'Saved'], ['warning', 'Budget 84 % used'], ['error', 'Couldn’t read job.yaml'], ['local', '● Local only']]],
];

const specimen = `
  <article class="specimen" style="background:${v('ui.card')};border-color:${v('ui.border')}">
    <div class="spec-stripe" style="background:${v('workspace.indigo')}"></div>
    <div class="spec-body">
      <div class="spec-row">
        <div>
          <div class="spec-title" style="color:${v('ui.foreground')}">Data Analyst (Werkstudent:in 40–60&nbsp;%)</div>
          <div class="spec-sub" style="color:${v('ui.muted-foreground')}">Statistikamt Zentralschweiz · Zug · posted 3&nbsp;days ago</div>
        </div>
        ${pill('status', 'in-process', 'In process')}
      </div>
      ${chain([['passed', 'Submitted'], ['passed', 'Screening'], ['current', 'Technical'], ['unknown', 'Next']], 'Rounds: submitted passed, screening passed, technical waiting, next unknown')}
      <div class="spec-row foot">
        <span class="badges">${pill('fit', 'strong', 'Strong · 82')} ${pill('readiness', 'approved', 'CV ready')}</span>
        <span style="color:${v('feedback.deadline')}" class="spec-meta">Interview in 2&nbsp;days</span>
      </div>
      <div class="spec-actions">
        <button type="button" class="btn primary">Prepare interview</button>
        <button type="button" class="btn ghost">Add note</button>
      </div>
    </div>
  </article>`;

const swatchGroups = [
  ['Surfaces', ['ui.background', 'ui.sidebar', 'ui.card', 'ui.popover', 'ui.muted', 'ui.accent', 'ui.sidebar-accent']],
  ['Text', ['ui.foreground', 'ui.sidebar-foreground', 'extra.foreground-secondary', 'ui.muted-foreground']],
  ['Lines and graphics', ['ui.border', 'extra.divider', 'extra.connector', 'ui.input', 'extra.placeholder']],
  ['Accent and actions', ['ui.primary', 'ui.primary-foreground', 'ui.destructive', 'ui.ring']],
];
const swatches = (theme, rels) =>
  `<ul class="swatches">${rels.map((rel) => `<li><span class="chip" style="background:${v(rel)}"></span><span class="sw-name">${rel.split('.').pop()}</span><code>${hexOf(theme, rel)}</code><span class="sw-alias">${aliasOf(theme, rel)}</span></li>`).join('')}</ul>`;

const tones = ['neutral', 'info', 'positive', 'warning', 'danger'];
const toneTable = (theme) => `<table class="tones"><thead><tr><th>Tone</th><th>Pill</th><th>On card</th><th>Solid</th><th>fg / bg / solid</th></tr></thead><tbody>${tones
  .map((t) => `<tr><td>${t}</td><td>${pill('tone', t, t === 'neutral' ? 'Not reviewed' : t === 'info' ? 'Good · 68' : t === 'positive' ? 'Strong · 82' : t === 'warning' ? 'Needs work' : 'Rejected')}</td><td style="color:${v(`tone.${t}.fg`)}">Text</td><td><span class="solid" style="background:${v(`tone.${t}.solid`)};color:${v(`tone.${t}.on-solid`)}">✓</span></td><td><code>${hexOf(theme, `tone.${t}.fg`)} ${hexOf(theme, `tone.${t}.bg`)} ${hexOf(theme, `tone.${t}.solid`)}</code></td></tr>`)
  .join('')}</tbody></table>`;

const stripeNames = Object.keys(tokens.light.color.workspace).filter((k) => !k.startsWith('$'));
const stripes = (theme) => `<ul class="stripes">${stripeNames
  .map((n, i) => `<li style="background:${v('ui.card')};border-color:${v('ui.border')}"><span class="stripe" style="background:${v(`workspace.${n}`)}"></span><span><span class="sw-name" style="color:${v('ui.foreground')}">${n}${i === 0 ? ' (default)' : ''}</span><code>${hexOf(theme, `workspace.${n}`)}</code></span></li>`)
  .join('')}</ul>`;

const salary = `<div class="salary"><div class="sal-track" style="background:${v('salary.track')}"><div class="sal-range" style="background:${v('salary.range')}"></div><div class="sal-median" style="background:${v('salary.median')}"></div><div class="sal-floor" style="background:${v('salary.floor')}"></div></div><div class="sal-legend" style="color:${v('ui.muted-foreground')}"><span>CHF&nbsp;28</span><span style="color:${v('ui.foreground')}">median CHF&nbsp;32 / hour</span><span>CHF&nbsp;37</span></div><div class="sal-note" style="color:${v('ui.muted-foreground')}">Floor CHF&nbsp;26 (amber line) · 3 sources</div></div>`;

const themePanels = (inner, title) => `<div class="pair">${THEMES.map((t) => `<section class="panel theme-${t}" aria-label="${title}, ${t} theme"><h3 class="panel-label">${t === 'light' ? 'Light' : 'Dark'}</h3>${inner(t)}</section>`).join('')}</div>`;

const typeRows = Object.keys(tokens.typography).filter((k) => !k.startsWith('$')).map((name) => {
  const t = get(`typography.${name}`).$value;
  const sample = { caption: 'Zuletzt geändert vor 3 Tagen', badge: 'Nicht überprüft', table: 'Werkstudent:in Datenanalyse · 40–60 %', body: 'Bewerbungsunterlagen für Statistikamt Zentralschweiz überprüfen', 'body-strong': 'Bewerbungen', 'card-title': 'Heute', 'section-title': 'Anforderungsabdeckung', 'dialog-title': 'Als eingereicht markieren', 'page-title': 'Guten Morgen, Jane' }[name];
  return `<tr><td><span class="t-name">${name}</span><span class="t-spec">${t.fontSize.value}/${Math.round(t.fontSize.value * t.lineHeight)} · ${t.fontWeight}${t.letterSpacing.value ? ` · ${t.letterSpacing.value} em` : ''}</span></td><td style="${typeCss(name)}">${sample.replace(/ (%)/g, '&nbsp;$1')}</td><td class="t-desc">${esc(get(`typography.${name}`).$description ?? '')}</td></tr>`;
}).join('');

const spaceRows = Object.entries(tokens.space).filter(([k]) => !k.startsWith('$')).map(([k, t]) => `<li><span class="sp-bar" style="width:${t.$value.value}px"></span><code>${k}</code><span>${t.$value.value} px</span></li>`).join('');
const radiusRows = Object.entries(tokens.radius).map(([k, t]) => `<li><span class="r-box" style="border-radius:${Math.min(t.$value.value, 28)}px"></span><code>${k} · ${t.$value.value === 9999 ? 'pill' : `${t.$value.value} px`}</code><span>${esc(t.$description ?? '')}</span></li>`).join('');

const fmt = (n) => n.toFixed(2);
const contrastTable = THEMES.map((theme) => {
  const rows = contrastRows.filter((r) => r.theme === theme);
  return `<details class="ctable" ${theme === 'light' ? 'open' : ''}><summary>${theme === 'light' ? 'Light' : 'Dark'} theme · ${rows.length} pairs · all pass</summary><table><thead><tr><th>Pair</th><th>Foreground</th><th>Background</th><th>Kind</th><th class="num">Ratio</th><th class="num">Needs</th><th>Result</th></tr></thead><tbody>${rows
    .map((r) => `<tr><td>${esc(r.label)}</td><td><span class="mini-chip" style="background:${r.fgHex}"></span><code>${r.fg}</code></td><td><span class="mini-chip" style="background:${r.bgHex}"></span><code>${r.bg}</code></td><td>${r.kind}</td><td class="num">${fmt(r.ratio)}</td><td class="num">${r.min}</td><td>${r.ok ? 'Pass' : 'Fail'}</td></tr>`)
    .join('')}</tbody></table></details>`;
}).join('');

const cvdTable = `<table><thead><tr><th>Theme</th><th>Pair</th><th>Vision</th><th class="num">L* a</th><th class="num">L* b</th><th class="num">Gap</th><th>Result</th></tr></thead><tbody>${cvdRows
  .map((r) => `<tr><td>${r.theme}</td><td>${r.label}</td><td>${r.vision}</td><td class="num">${r.la.toFixed(1)}</td><td class="num">${r.lb.toFixed(1)}</td><td class="num">${r.gap.toFixed(1)}</td><td>${r.ok ? 'Pass' : 'Fail'}</td></tr>`)
  .join('')}</tbody></table>`;
const minStripe = Object.fromEntries(THEMES.map((t) => [t, stripeRows.filter((r) => r.theme === t).reduce((m, r) => (r.d < m.d ? r : m))]));

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>career-aid · Design sheet</title>
<!-- Generated by build-design-sheet.mjs from tokens.json. Don't edit by hand. -->
<style>
.theme-light { ${themeCss('light')} }
.theme-dark { ${themeCss('dark')} }
:root { --font: ${tokens.font.family.sans.$value.map((f) => (f.includes('-') ? f : `"${f}"`)).join(', ')}; --mono: ${tokens.font.family.mono.$value.join(', ')}; --ease: ${easing}; --fast: ${ms('duration.fast')}; --base: ${ms('duration.base')}; --slow: ${ms('duration.slow')}; --pulse: ${ms('duration.pulse')}; }
* { box-sizing: border-box; }
html { font-family: var(--font); font-size: 14px; line-height: 1.45; -webkit-font-smoothing: antialiased; }
body { margin: 0; background: var(--ui-background); color: var(--ui-foreground); }
code { font-family: var(--mono); font-size: 12px; }
a { color: var(--ui-primary); }
:focus-visible { outline: ${px('focus.width')} solid var(--ui-ring); outline-offset: ${px('focus.offset')}; }
.wrap { max-width: 1200px; margin: 0 auto; padding: 40px 40px 96px; }
header.top { display: grid; gap: 32px; padding-bottom: 40px; border-bottom: 1px solid var(--ui-border); }
h1 { ${typeCss('page-title')}; margin: 0 0 12px; font-size: 34px; }
.lede { color: var(--extra-foreground-secondary); max-width: 64ch; margin: 0 0 16px; }
.facts { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.facts li { background: var(--ui-card); border: 1px solid var(--ui-border); border-radius: 999px; padding: 2px 10px; ${typeCss('caption')}; color: var(--extra-foreground-secondary); }
.specimens { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border-radius: ${px('radius.2xl')}; overflow: hidden; border: 1px solid var(--ui-border); }
.specimens > div { padding: 32px 40px; background: var(--ui-background); }
nav.toc { display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 16px 0; border-bottom: 1px solid var(--ui-border); ${typeCss('body-strong')}; }
nav.toc a { color: var(--ui-sidebar-foreground); text-decoration: none; border-radius: 6px; padding: 2px 4px; }
nav.toc a:hover { color: var(--ui-primary); }
section.block { padding: 48px 0 8px; }
h2 { ${typeCss('dialog-title')}; margin: 0 0 6px; }
h2 + p, .intro { color: var(--extra-foreground-secondary); max-width: 72ch; margin: 0 0 20px; }
h4 { ${typeCss('card-title')}; margin: 20px 0 10px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.panel { background: var(--ui-card); color: var(--ui-foreground); border: 1px solid var(--ui-border); border-radius: ${px('radius.xl')}; padding: 20px; min-width: 0; }
.panel h4:first-of-type { margin-top: 4px; }
.panel-label { ${typeCss('caption')}; font-weight: 600; color: var(--ui-muted-foreground); margin: 0 0 8px; }
.swatches { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.swatches li { display: grid; grid-template-columns: 28px 1fr auto; column-gap: 10px; align-items: center; }
.chip { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--ui-border); grid-row: span 2; }
.sw-name { ${typeCss('body-strong')}; }
.swatches code { color: var(--ui-muted-foreground); }
.sw-alias { ${typeCss('caption')}; color: var(--ui-muted-foreground); grid-column: 2 / 4; }
.sw-alias:empty { display: none; }
.pill { display: inline-flex; align-items: center; gap: 4px; ${typeCss('badge')}; font-variant-numeric: tabular-nums; border: 1px solid; border-radius: 999px; padding: 1px 9px; white-space: nowrap; }
.set { display: grid; grid-template-columns: 9.5em 1fr; gap: 10px 12px; align-items: start; }
.set + .set { margin-top: 14px; }
.set-name { ${typeCss('caption')}; color: var(--ui-muted-foreground); padding-top: 3px; }
.set-items { display: flex; flex-wrap: wrap; gap: 6px; }
table { border-collapse: collapse; width: 100%; ${typeCss('table')}; }
th { text-align: left; font-weight: 600; color: var(--ui-muted-foreground); ${typeCss('caption')}; font-weight: 600; padding: 6px 8px; border-bottom: 1px solid var(--ui-border); }
td { padding: 6px 8px; border-bottom: 1px solid var(--extra-divider); vertical-align: middle; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.tones code { color: var(--ui-muted-foreground); white-space: nowrap; }
.solid { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 999px; font-size: 12px; font-weight: 700; }
.chain { display: flex; align-items: flex-start; overflow-x: auto; }
.step { display: grid; justify-items: center; gap: 4px; min-width: 64px; flex: none; }
.node { width: ${px('stroke.node-size')}; height: ${px('stroke.node-size')}; display: block; }
.step-label { ${typeCss('caption')}; color: var(--ui-muted-foreground); }
.step-label.struck { text-decoration: line-through; }
.link.full { flex: 0 1 24px; min-width: 8px; margin-inline: -12px; height: 2px; margin-top: 9px; background: var(--rounds-connector); }
.chain.mini { align-items: center; }
.node.mini { width: ${px('stroke.node-size-mini')}; height: ${px('stroke.node-size-mini')}; }
.link.mini { width: 8px; height: 1.5px; background: var(--rounds-connector); }
.chain-row { display: grid; gap: 8px; padding: 10px 0; border-bottom: 1px solid var(--extra-divider); }
.chain-row:last-child { border-bottom: 0; }
.pulse { transform-origin: 10px 10px; animation: pulse var(--pulse) var(--ease) infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .45; transform: scale(.7); } }
.specimen { position: relative; border: 1px solid; border-radius: ${px('radius.xl')}; overflow: hidden; }
.spec-stripe { position: absolute; left: 0; top: 16px; bottom: 16px; width: ${px('stroke.stripe-width')}; border-radius: 0 2px 2px 0; }
.spec-body { padding: 16px 20px 18px 22px; display: grid; gap: 14px; }
.spec-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.spec-row.foot { align-items: center; flex-wrap: wrap; }
.spec-title { ${typeCss('card-title')}; }
.spec-sub, .spec-meta { ${typeCss('caption')}; }
.spec-meta { font-weight: 600; }
.badges { display: inline-flex; gap: 6px; flex-wrap: wrap; }
.spec-actions { display: flex; gap: 8px; }
.btn { font: inherit; ${typeCss('body-strong')}; border-radius: ${px('radius.lg')}; padding: 6px 14px; white-space: nowrap; border: 1px solid transparent; cursor: pointer; transition: background-color var(--fast) var(--ease); }
.btn.primary { background: var(--ui-primary); color: var(--ui-primary-foreground); }
.btn.ghost { background: transparent; color: var(--ui-foreground); border-color: var(--ui-border); }
.btn.ghost:hover { background: var(--ui-accent); }
.btn:active:not(:disabled, [aria-disabled='true']) { background-image: linear-gradient(var(--extra-pressed-overlay), var(--extra-pressed-overlay)); }
.btn:focus-visible, .field:focus-visible, .nav-demo a:focus-visible { outline: ${px('focus.width')} solid var(--ui-ring); outline-offset: ${px('focus.offset')}; }
.field { font: inherit; background: var(--ui-card); color: var(--ui-foreground); border: 1px solid var(--ui-input); border-radius: ${px('radius.lg')}; padding: 6px 10px; width: 100%; max-width: 260px; }
.field::placeholder { color: var(--ui-muted-foreground); }
.focus-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.nav-demo { background: var(--ui-sidebar); border-radius: ${px('radius.lg')}; padding: 8px; display: grid; gap: 2px; width: 180px; }
.nav-demo a { color: var(--ui-sidebar-foreground); text-decoration: none; border-radius: ${px('radius.md')}; padding: 6px 12px; ${typeCss('body-strong')}; }
.nav-demo a[aria-current] { background: var(--ui-sidebar-accent); color: var(--ui-sidebar-accent-foreground); box-shadow: var(--shadow-raised); }
.stripes { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.stripes li { display: flex; gap: 10px; align-items: center; border: 1px solid; border-radius: ${px('radius.lg')}; padding: 8px 10px; }
.stripes li > span:last-child { display: grid; }
.stripes code { color: var(--ui-muted-foreground); }
.stripe { width: ${px('stroke.stripe-width')}; height: 28px; border-radius: ${px('radius.xs')}; flex: none; }
.salary { max-width: 360px; }
.sal-track { position: relative; height: 10px; border-radius: 999px; }
.sal-range { position: absolute; left: 18%; right: 22%; top: 0; bottom: 0; border-radius: 999px; }
.sal-median { position: absolute; left: 46%; top: -3px; width: 3px; height: 16px; border-radius: 2px; }
.sal-floor { position: absolute; left: 9%; top: -3px; width: 2px; height: 16px; border-radius: 2px; }
.sal-legend { display: flex; justify-content: space-between; margin-top: 6px; ${typeCss('caption')}; font-variant-numeric: tabular-nums; }
.sal-note { ${typeCss('caption')}; margin-top: 2px; }
.type td:nth-child(2) { color: var(--ui-foreground); }
.t-name { display: block; ${typeCss('body-strong')}; }
.t-spec, .t-desc { ${typeCss('caption')}; color: var(--ui-muted-foreground); }
.type td:first-child { width: 12em; }
.type td:last-child { width: 16em; }
.rule-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.rule-list li { display: grid; grid-template-columns: 200px 120px 1fr; gap: 12px; align-items: center; }
.sp-bar { height: 12px; background: var(--ui-primary); border-radius: 2px; justify-self: start; opacity: .85; }
.r-box { width: 40px; height: 28px; background: var(--ui-card); border: 2px solid var(--ui-input); justify-self: start; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px 40px; }
.elev { display: flex; gap: 16px; flex-wrap: wrap; }
.elev > div { background: var(--ui-card); color: var(--ui-foreground); border: 1px solid var(--ui-border); border-radius: ${px('radius.xl')}; padding: 14px 16px; min-width: 130px; ${typeCss('caption')}; }
.elev .e-raised { box-shadow: var(--shadow-raised); border-radius: ${px('radius.md')}; }
.elev .e-overlay { box-shadow: var(--shadow-overlay); background: var(--ui-popover); border-radius: ${px('radius.2xl')}; }
.elev strong { display: block; ${typeCss('body-strong')}; }
.motion-demo { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.motion-track { position: relative; width: 240px; height: 28px; background: var(--ui-muted); border-radius: 999px; }
.motion-dot { position: absolute; left: 4px; top: 4px; width: 20px; height: 20px; border-radius: 999px; background: var(--ui-primary); transition: transform var(--slow) var(--ease); }
.motion-track.on .motion-dot { transform: translateX(212px); }
.ctable { border: 1px solid var(--ui-border); border-radius: ${px('radius.xl')}; background: var(--ui-card); padding: 4px 12px; margin-bottom: 12px; }
.ctable summary { cursor: pointer; padding: 8px 0; ${typeCss('body-strong')}; }
.ctable code { font-size: 11px; }
.mini-chip { display: inline-block; width: 10px; height: 10px; border-radius: 3px; border: 1px solid var(--ui-input); margin-right: 6px; vertical-align: -1px; }
.mapping code { white-space: nowrap; }
footer { margin-top: 64px; padding-top: 16px; border-top: 1px solid var(--ui-border); color: var(--ui-muted-foreground); ${typeCss('caption')}; }
@media (prefers-reduced-motion: reduce) {
  .pulse { animation: none; }
  .motion-dot { transition: opacity var(--fast) linear; }
  .motion-track.on .motion-dot { transform: translateX(212px); }
  * { scroll-behavior: auto !important; }
}
@media (max-width: 900px) {
  .wrap { padding: 24px 16px 64px; }
  header.top, .pair, .cols, .specimens { grid-template-columns: 1fr; }
  .rule-list li { grid-template-columns: 120px 80px 1fr; }
  .type td:last-child { display: none; }
}
</style>
</head>
<body class="theme-light">
<div class="wrap">

<header class="top">
  <div>
    <h1>Design sheet</h1>
    <p class="lede">The tokens behind every career-aid screen, in light and dark: direction B, calm workspace. Colour appears only where something needs attention, and every status also carries a word or a shape.</p>
    <ul class="facts">
      <li>${contrastRows.length} contrast pairs, all pass</li>
      <li>${cvdRows.length} colour-vision checks</li>
      <li>8 workspace stripes</li>
      <li>Source: <code>tokens.json</code> (DTCG 2025.10)</li>
    </ul>
  </div>
  <div class="specimens" aria-label="Sample application card in both themes">
    <div class="theme-light">${specimen}</div>
    <div class="theme-dark">${specimen}</div>
  </div>
</header>

<nav class="toc" aria-label="Sections">
  <a href="#colour">Colour</a><a href="#tones">Tones</a><a href="#semantic">Status sets</a><a href="#rounds">RoundsChain</a><a href="#workspace">Workspace stripes</a><a href="#type">Type</a><a href="#space">Space and shape</a><a href="#elevation">Elevation and focus</a><a href="#motion">Motion</a><a href="#contrast">Contrast proof</a><a href="#mapping">Using the tokens</a>
</nav>

<section class="block" id="colour">
  <h2>Colour</h2>
  <p>Zinc neutrals, white cards and one indigo. In dark, surfaces get lighter the higher they sit: sidebar, page, card, popover. Names follow shadcn/ui; <em>accent</em> is the hover fill, the brand indigo is <em>primary</em>.</p>
  ${themePanels((t) => swatchGroups.map(([name, rels]) => `<h4>${name}</h4>${swatches(t, rels)}`).join(''), 'Colour')}
</section>

<section class="block" id="tones">
  <h2>Tones</h2>
  <p>Five tones carry every status. Pills are dark text on a light tint (light) or light text on a dark tint (dark). Solid is for graphics such as RoundsChain nodes. Amber and red are kept for things that need action.</p>
  ${themePanels(toneTable, 'Tones')}
</section>

<section class="block" id="semantic">
  <h2>Status sets</h2>
  <p>Each set points at a tone, so one change to a tone changes every place it is used. The word is always there; the colour only helps scanning.</p>
  ${themePanels(() => SETS.map(([group, name, items]) => `<div class="set"><span class="set-name">${name}</span><span class="set-items">${items.map(([k, label]) => pill(group, k, label)).join('')}</span></div>`).join('') + `<h4>Salary bar</h4>${salary}`, 'Status sets')}
</section>

<section class="block" id="rounds">
  <h2>RoundsChain</h2>
  <p>Six node states (spec §9). Each has its own shape, so the chain reads without colour: check, cross, ring with a pulsing dot, plain ring, dashed ring with a question mark, struck through. The pulse stops when reduced motion is on.</p>
  ${themePanels(() => `
    <div class="chain-row"><span class="set-name">All six states</span>${chain([['passed', 'Passed'], ['failed', 'Failed'], ['current', 'Current'], ['planned', 'Planned'], ['unknown', 'Unknown'], ['cancelled', 'Cancelled']], 'The six node states')}</div>
    <div class="chain-row"><span class="set-name">Waiting, next unknown</span>${chain([['passed', 'Submitted'], ['current', 'Screening'], ['unknown', 'Next']], 'Rounds: submitted passed, screening waiting, next unknown')}</div>
    <div class="chain-row"><span class="set-name">Known process</span>${chain([['passed', 'Submitted'], ['passed', 'Call'], ['current', 'Case'], ['planned', 'Final'], ['planned', 'Offer']], 'Rounds: submitted and call passed, case scheduled, final and offer planned')}</div>
    <div class="chain-row"><span class="set-name">Failed round</span>${chain([['passed', 'Submitted'], ['failed', 'Technical'], ['cancelled', 'Final']], 'Rounds: submitted passed, technical failed, final cancelled')}</div>
    <div class="chain-row"><span class="set-name">Mini, on cards</span>${chain([['passed'], ['passed'], ['current'], ['unknown']], 'Rounds: two passed, one waiting, next unknown', 'mini')}</div>`, 'RoundsChain')}
</section>

<section class="block" id="workspace">
  <h2>Workspace stripes</h2>
  <p>Each workspace (a data folder, decision 0013) gets one of eight stripe colours, shown on the switcher card and along the top edge of the window, so two workspaces never look alike. Every stripe reaches 3:1 against the sidebar and cards; the closest two differ by ΔE ${minStripe.light.d.toFixed(0)} in light (${minStripe.light.a} and ${minStripe.light.b}) and ${minStripe.dark.d.toFixed(0)} in dark. The first five double as chart colours.</p>
  ${themePanels(stripes, 'Workspace stripes')}
</section>

<section class="block" id="type">
  <h2>Type</h2>
  <p>Inter, six sizes, four weights. The samples are German because German strings are the long ones (principle 7). Numbers use tabular figures; ranges and amounts never break across lines.</p>
  <table class="type"><thead><tr><th>Style</th><th>Sample</th><th>Use</th></tr></thead><tbody>${typeRows}</tbody></table>
</section>

<section class="block" id="space">
  <h2>Space and shape</h2>
  <p>${esc(descOf('space'))}</p>
  <div class="cols">
    <div><h4>Spacing</h4><ul class="rule-list">${spaceRows}</ul></div>
    <div><h4>Radii</h4><ul class="rule-list">${radiusRows}</ul>
      <h4>Layout</h4><table><tbody>${Object.entries(tokens.layout).map(([k, t]) => `<tr><td><code>${k}</code></td><td class="num">${fmtValue(t.$value)}</td><td class="t-desc">${esc(t.$description ?? '')}</td></tr>`).join('')}</tbody></table>
    </div>
  </div>
</section>

<section class="block" id="elevation">
  <h2>Elevation and focus</h2>
  <p>Flat by default: cards are told apart by a border and by white against grey. One small shadow marks the active nav item; one soft shadow lifts popovers and dialogs. Press Tab to walk through the controls below: the focus ring is 2&nbsp;px indigo with a 2&nbsp;px gap.</p>
  ${themePanels(() => `
    <div class="elev"><div><strong>Flat</strong>Cards, fields</div><div class="e-raised"><strong>Raised</strong>Active nav item</div><div class="e-overlay"><strong>Overlay</strong>Popover, dialog</div></div>
    <h4>Focus</h4>
    <div class="focus-row">
      <nav class="nav-demo" aria-label="Sample navigation"><a href="#elevation" aria-current="page">Inbox</a><a href="#elevation">Bewerbungen</a></nav>
      <div style="display:grid;gap:10px;flex:1;min-width:180px">
        <input class="field" type="text" placeholder="Search jobs, applications…" aria-label="Sample search field">
        <span class="focus-row"><button type="button" class="btn primary">Start application</button><button type="button" class="btn ghost">Dismiss…</button></span>
      </div>
    </div>`, 'Elevation and focus')}
</section>

<section class="block" id="motion">
  <h2>Motion</h2>
  <p>${esc(descOf('duration'))} One curve for everything: <code>${easing}</code>.</p>
  <table><tbody>${['fast', 'base', 'slow', 'pulse'].map((k) => `<tr><td><code>duration.${k}</code></td><td class="num">${ms(`duration.${k}`)}</td><td class="t-desc">${esc(descOf(`duration.${k}`))}</td></tr>`).join('')}</tbody></table>
  <div class="motion-demo" style="margin-top:16px">
    <button type="button" class="btn ghost" id="play" aria-pressed="false">Play duration.slow</button>
    <div class="motion-track" id="track" aria-hidden="true"><span class="motion-dot"></span></div>
  </div>
</section>

<section class="block" id="contrast">
  <h2>Contrast proof</h2>
  <p>Computed by <code>build-design-sheet.mjs</code> with the WCAG 2 formula on the token values. Text needs ${TEXT}:1 and graphics and component borders ${GRAPHIC}:1 (WCAG 2.2 AA). A surface pair, a component fill on the surface it sits on, needs ${SURFACE}:1: WCAG sets no number for it, since the label identifies the button. The build fails if any pair falls short, so this table can't show a failure.</p>
  ${contrastTable}
  <h4>Colour vision</h4>
  <p class="intro">Passed and failed must differ in lightness, not only in hue, for normal, protan and deutan vision (Machado 2009 simulation). The gap is in CIELAB L*; the build needs at least ${MIN_LIGHTNESS_GAP}. Shapes and words carry the meaning as well.</p>
  ${cvdTable}
</section>

<section class="block" id="mapping">
  <h2>Using the tokens</h2>
  <p>For M0.8. <code>tokens.json</code> is the only place values live; edit it, then run <code>node docs/design/build-design-sheet.mjs</code> to check contrast and rebuild this page.</p>
  <table class="mapping"><thead><tr><th>Token group</th><th>In code (M0.8)</th></tr></thead><tbody>
    <tr><td><code>light.color.ui.*</code>, <code>dark.color.ui.*</code></td><td>shadcn variables one to one: <code>--background</code>, <code>--primary</code>, <code>--sidebar-accent</code> … in <code>:root</code> and <code>.dark</code>, exposed through Tailwind v4 <code>@theme inline</code> as <code>--color-*</code>.</td></tr>
    <tr><td><code>extra</code>, <code>tone</code>, <code>fit</code>, <code>readiness</code>, <code>status</code>, <code>rounds</code>, <code>filter</code>, <code>coverage</code>, <code>checklist</code>, <code>diff</code>, <code>feedback</code>, <code>salary</code>, <code>workspace</code></td><td>Extra variables named by path (<code>--fit-strong-bg</code>, <code>--rounds-current-border</code>), also exposed as <code>--color-*</code>. Components use the set names, never a tone directly.</td></tr>
    <tr><td><code>shadow.*</code></td><td><code>--shadow-raised</code>, <code>--shadow-overlay</code>, per theme.</td></tr>
    <tr><td><code>typography</code>, <code>font</code></td><td>Tailwind <code>--text-*</code> sizes with line heights; Inter bundled.</td></tr>
    <tr><td><code>space</code>, <code>radius</code>, <code>layout</code>, <code>stroke</code>, <code>focus</code></td><td>Spacing equals Tailwind's 4&nbsp;px default; radii as <code>--radius-*</code>.</td></tr>
    <tr><td><code>duration</code>, <code>easing</code></td><td><code>--duration-*</code>, <code>--ease-standard</code>; a reduced-motion rule turns movement into fades.</td></tr>
  </tbody></table>
</section>

<footer>Generated from tokens.json by build-design-sheet.mjs. Roadmap step D.4 · principles.md · direction.md · information-architecture.md. Inter is loaded from your system if installed; otherwise the page falls back to system-ui.</footer>
</div>
<script>
const play = document.getElementById('play');
const track = document.getElementById('track');
play.addEventListener('click', () => {
  const on = track.classList.toggle('on');
  play.setAttribute('aria-pressed', String(on));
});
</script>
</body>
</html>
`;

writeFileSync(sheetPath, html);
console.log(`wrote ${sheetPath}`);

// ---------------------------------------------------------------- mock-up CSS (D.7)
// Every token as a CSS custom property: colours and shadows per theme (light on :root, dark on
// [data-theme="dark"]), the rest once. Names drop the theme and "color." prefix: --ui-background,
// --fit-strong-fg, --radius-xl, --space-4, --type-body-size.

function sharedCss() {
  const lines = ['space', 'radius', 'focus', 'stroke', 'layout', 'duration'].flatMap((group) => dimLines(group));
  lines.push(`--font-sans: ${fontSans()};`);
  lines.push(`--font-mono: ${fontMono()};`);
  lines.push(`--easing-standard: ${easing};`);
  walk(tokens.typography, [], (token, path) => {
    const t = token.$value;
    const name = path.join('-');
    lines.push(`--type-${name}-size: ${t.fontSize.value}px;`, `--type-${name}-weight: ${t.fontWeight};`,
      `--type-${name}-line: ${t.lineHeight};`, `--type-${name}-tracking: ${t.letterSpacing.value}em;`);
  });
  return lines;
}

const indent = (css) => css.split(/ (?=--)/).map((l) => `  ${l}`).join('\n');
const mockupCss = `/* Generated by build-design-sheet.mjs from tokens.json (decision 0014). Do not edit. */
:root {
  color-scheme: light;
${block(sharedCss())}
${indent(themeCss('light'))}
}
[data-theme="dark"] {
  color-scheme: dark;
${indent(themeCss('dark'))}
}
`;
writeFileSync(mockupCssPath, mockupCss);
console.log(`wrote ${mockupCssPath}`);

// ---------------------------------------------------------------- app theme (M0.8)
// shadcn variables for ui.* and extra.* (--background, --link), the other colour sets by path
// (--fit-strong-bg), all exposed to Tailwind v4 as --color-*. Tones are left out on purpose:
// components use the set names (components.md). Light on :root, dark on .dark.

const APP_GROUPS = Object.keys(tokens.light.color).filter((g) => !g.startsWith('$') && g !== 'tone');
const appName = (group, path) => (group === 'ui' || group === 'extra' ? path : [group, ...path]).join('-');

/** [name, value] for every app colour of a theme. */
function appColourPairs(theme) {
  const pairs = [];
  for (const group of APP_GROUPS) {
    walk(tokens[theme].color[group], [], (_, path) => {
      pairs.push([appName(group, path), cssColour(resolve(`${theme}.color.${group}.${path.join('.')}`).value)]);
    });
  }
  return pairs;
}

function appColours(theme) {
  return [
    ...appColourPairs(theme).map(([name, value]) => `--${name}: ${value};`),
    ...shadowNames(theme).map((name) => `--elevation-${name}: ${cssShadow(tokens[theme].shadow[name])};`),
  ];
}

function appTheme() {
  const lines = appColourPairs('light').map(([name]) => `--color-${name}: var(--${name});`);
  for (const name of shadowNames('light')) lines.push(`--shadow-${name}: var(--elevation-${name});`);
  lines.push(`--font-sans: "Inter Variable", ${fontSans()};`);
  lines.push(`--font-mono: ${fontMono()};`);
  walk(tokens.typography, [], (token, path) => {
    const t = token.$value;
    const name = path.join('-');
    lines.push(`--text-${name}: ${t.fontSize.value}px;`, `--text-${name}--line-height: ${t.lineHeight};`,
      `--text-${name}--font-weight: ${t.fontWeight};`, `--text-${name}--letter-spacing: ${t.letterSpacing.value}em;`);
  });
  lines.push(...dimLines('radius', (path) => `--radius-${path.join('-')}`));
  lines.push(`--spacing: ${get('space.1').$value.value}px;`, `--ease-standard: ${easing};`);
  return lines;
}

function appShared() {
  const lines = ['focus', 'stroke', 'layout', 'duration'].flatMap((group) => dimLines(group));
  // shadcn components size some corners as calc(var(--radius) - n px); their base radius is our lg.
  lines.push(`--radius: ${px('radius.lg')};`);
  return lines;
}

const appCss = `/* Generated by docs/design/build-design-sheet.mjs from tokens.json (decision 0014). Do not edit. */
@theme inline {
${block(appTheme())}
}
:root {
  color-scheme: light;
${block(appShared())}
${block(appColours('light'))}
}
.dark {
  color-scheme: dark;
${block(appColours('dark'))}
}
`;
writeFileSync(appCssPath, appCss);
console.log(`wrote ${appCssPath}`);

// The theme's names for code: the class merger (lib/cn.ts) and the kitchen sink read them here
// instead of copying them. Colours are grouped by set, as CSS variable names without "--".
const appNames = {
  textStyles: [],
  shadows: shadowNames('light'),
  radii: [],
  colours: Object.fromEntries(APP_GROUPS.map((group) => [group, []])),
};
walk(tokens.typography, [], (_, path) => appNames.textStyles.push(path.join('-')));
walk(tokens.radius, [], (_, path) => appNames.radii.push(path.join('-')));
for (const group of APP_GROUPS) walk(tokens.light.color[group], [], (_, path) => appNames.colours[group].push(appName(group, path)));
writeFileSync(appNamesPath, `${JSON.stringify(appNames, null, 2)}\n`);
console.log(`wrote ${appNamesPath}`);
