/** Bounded grammar vocabulary, never a rewrite of user text or evidence.
 * Only scaffold checks may omit these standalone unquoted courtesy tokens.
 * Quotes remain data boundaries and are not normalized away. */
export const ACTION_POLITENESS_WORDS = ['נא', 'אנא', 'בבקשה', 'please'] as const;
const courtesy = new RegExp('(?<![\\p{L}\\p{N}_])(?:'+ACTION_POLITENESS_WORDS.join('|')+')(?![\\p{L}\\p{N}_])', 'giu');
export function actionScaffoldWithoutPoliteness(scaffold: string): string {
  if (/["'“”„‘’״]/u.test(scaffold)) return scaffold.trim();
  return scaffold.replace(courtesy, ' ').trim();
}
export function onlyActionPoliteness(scaffold: string): boolean {
  return !!scaffold.trim() && actionScaffoldWithoutPoliteness(scaffold) === '';
}
