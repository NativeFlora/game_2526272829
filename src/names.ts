// Player names: slurs and profanity (including leetspeak and stretched-letter dodges) never show.
// Shared by the game and the board Worker. Uses obscenity's English dataset, plus a few hate terms it lacks.
import { DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers, pattern } from 'obscenity';

const EXTRA = ['hitler', 'nazi', 'heil', 'swastika'];
let matcher: RegExpMatcher | null = null;
/** Does this name contain a slur or profanity? Also checked with spaces and punctuation removed ("f u c k"). */
export function badName(name: string): boolean {
  if (!matcher) {
    const data = new DataSet<{ originalWord: string }>().addAll(englishDataset);
    for (const w of EXTRA) data.addPhrase(p => p.setMetadata({ originalWord: w }).addPattern(pattern`${w}`));
    matcher = new RegExpMatcher({ ...data.build(), ...englishRecommendedTransformers });
  }
  return /k[^a-z]*k[^a-z]*k/i.test(name) || matcher.hasMatch(name) || matcher.hasMatch(name.replace(/[^\p{L}\p{N}]+/gu, ''));
}
/** What a name shows as anywhere other players can see it. */
export const ANON = 'Anonymous';
export const cleanName = (name: unknown, max = 16): string => {
  const n = String(name ?? '').trim().slice(0, max);
  return !n || badName(n) ? ANON : n;
};
