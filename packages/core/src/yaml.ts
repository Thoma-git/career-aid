// The one YAML module (decision 0026): read with js-yaml, write with yaml, both on the YAML 1.2 core
// schema. No other code imports either library.
import { CORE_SCHEMA, load } from 'js-yaml';
import {
  type Document,
  isMap,
  isNode,
  isScalar,
  isSeq,
  type Node,
  parseDocument,
  stringify,
  type ToStringOptions,
} from 'yaml';

const WRITE: ToStringOptions = { lineWidth: 0 };

/** Parses one YAML document. Throws on invalid YAML, duplicate keys or a second document. */
export function parseYaml(text: string): unknown {
  return load(text, { schema: CORE_SCHEMA });
}

/** Serialises data as one YAML document, LF line endings, no line folding. */
export function stringifyYaml(value: unknown): string {
  return stringify(value, { version: '1.2', schema: 'core', ...WRITE });
}

/**
 * Rewrites a YAML file so it holds `value`, changing only what changed: values that stay keep
 * their nodes, so comments, key order and quoting the user wrote survive (decision 0026). Maps are
 * compared key by key, lists item by item. Throws if `text` isn't valid YAML, so a broken file is
 * never overwritten.
 */
export function updateYaml(text: string, value: unknown): string {
  if (text.trim() === '') return stringifyYaml(value);
  // The same checks parseYaml makes (duplicate keys, a second document), on the yaml side too.
  parseYaml(text);
  const doc = parseDocument(text, { version: '1.2', schema: 'core' });
  const [error] = doc.errors;
  if (error) throw error;
  (doc as Document).contents = merge(doc, doc.contents, value);
  return doc.toString(WRITE);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function merge(doc: Document, node: unknown, value: unknown): Node {
  if (isRecord(value) && isMap(node)) {
    const wanted = new Map(Object.entries(value).filter(([, v]) => v !== undefined));
    node.items = node.items.filter((pair) => {
      // Read as data, `2024:` or `true:` become the string keys "2024" and "true".
      if (!isScalar(pair.key)) return false;
      const key = String(pair.key.value);
      if (!wanted.has(key)) return false;
      pair.value = merge(doc, pair.value, wanted.get(key));
      wanted.delete(key);
      return true;
    });
    for (const [key, v] of wanted) node.items.push(doc.createPair(key, v));
    return node;
  }
  if (Array.isArray(value) && isSeq(node)) {
    node.items = value.map((item, i) => merge(doc, node.items[i], item));
    return node;
  }
  // A scalar that keeps its type keeps its node, so a quoted string stays quoted.
  if (
    isScalar(node) &&
    value !== null &&
    node.value !== null &&
    typeof node.value === typeof value
  ) {
    node.value = value;
    return node;
  }
  if (isScalar(node) && node.value === value) return node;
  const fresh = doc.createNode(value);
  if (isNode(node)) {
    if (node.commentBefore) fresh.commentBefore = node.commentBefore;
    if (node.comment) fresh.comment = node.comment;
  }
  return fresh;
}
