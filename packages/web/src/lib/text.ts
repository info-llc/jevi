// comparar textos tecleados sin mirar mayúsculas ni tildes
const MARKS_RE = /\p{M}/gu;
const fold = (text: string): string => text.normalize('NFD').replace(MARKS_RE, '').toLowerCase();

/** `text` contiene cada palabra de `search` */
export function matches(text: string, search: string): boolean {
  const folded = fold(text);
  return fold(search).split(/\s+/).filter(Boolean).every((word) => folded.includes(word));
}
