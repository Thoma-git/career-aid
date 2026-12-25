/** Lowercase, without accents, "ß" as "ss": "Zürich" and "zurich" are one term. */
export function normalizeTerm(term: string): string {
  return term.toLowerCase().replaceAll('ß', 'ss').normalize('NFKD').replace(/\p{M}/gu, '');
}
