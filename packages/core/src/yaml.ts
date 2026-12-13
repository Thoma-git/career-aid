// The one YAML module (decision 0026): read with js-yaml, write with yaml, both on the YAML 1.2 core
// schema. No other code imports either library.
import { CORE_SCHEMA, load } from 'js-yaml';
import { stringify } from 'yaml';

/** Parses one YAML document. Throws on invalid YAML, duplicate keys or a second document. */
export function parseYaml(text: string): unknown {
  return load(text, { schema: CORE_SCHEMA });
}

/** Serialises data as one YAML document, LF line endings, no line folding. */
export function stringifyYaml(value: unknown): string {
  return stringify(value, { version: '1.2', schema: 'core', lineWidth: 0 });
}
