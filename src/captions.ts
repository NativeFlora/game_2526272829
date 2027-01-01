// The meme caption over a clip (scripts/clip.ts): one line for the whole video, picked by how its final fight really went.
// Only the clip page uses this; the site's build drops it.
import type { Exchange } from './exchanges';

/** How a fight went for the hero, from barely scratched to dead. */
export type Mood = 'untouched' | 'easy' | 'fine' | 'close' | 'clutch' | 'revived' | 'nearly' | 'lost' | 'crushed';

export function moodOf(acts: Exchange[], maxHp: number, foesHp: number): Mood {
  const end = acts[acts.length - 1], low = Math.min(...acts.map(x => x.low)) / Math.max(1, maxHp);
  if (end.lost) { const left = end.end.foes.reduce((n, x) => n + Math.max(0, x), 0) / Math.max(1, foesHp); return left <= 0.2 ? 'nearly' : left >= 0.6 ? 'crushed' : 'lost'; }
  if (acts.some(x => x.revived)) return 'revived';
  if (low <= 0.12) return 'clutch';
  if (low <= 0.3) return 'close';
  return acts.every(x => !x.down) ? 'untouched' : low >= 0.7 ? 'easy' : 'fine';
}

// Each has to be true of every fight in its mood, and short enough for one line (35 characters, an emoji counting as 3).
const LINES: Record<Mood, string[]> = {
  untouched: ['bro never saw it coming 💀', 'not a single scratch 🥱', 'zero damage. ZERO. 💀', 'did not even get touched 💀', 'someone check on the enemy 💀'],
  easy: ['bro never saw it coming 💀', 'this was not a fair fight 💀', 'they picked the wrong hero 😤', 'that was just disrespectful 💀', 'light work 🥱', 'bro got sent home 💀',
    'call an ambulance (not for me) 💀', 'this should be illegal 💀', 'that was the hard part? 💀', 'someone nerf this build 😭'],
  fine: ['wait for the last hit 👀', 'built different 😤', 'let bro cook 🔥', 'one run a day. no retries. 😤', 'the build was the cheat code 🔥', 'do NOT blink 👀', 'cooked. absolutely cooked. 🔥',
    'rate this build 1-10 👇', 'and THAT is how you do it 😤', 'could you beat this run? 👀'],
  close: ['had us in the first half 😅', 'watch the health bar 👀', 'never in doubt (lying) 😅', 'this got WAY too close 😰', 'heart rate: 180 💓', 'my heart cannot take this 😭', 'wait for the last hit 👀', 'bro was sweating 😅'],
  clutch: ['HOW is bro still alive 😭', 'one sneeze from death 😭', 'survived on pure vibes 😭', 'watch the health bar 😭', 'clutch of the century 🔥', 'bro was COOKED and still won 😭', 'no way that worked 😭', 'never give up, they said 😭'],
  revived: ['bro said "not today" 💀', 'wait for the comeback 👀', 'death was just a suggestion 💀', 'literally came back for this 🔥'],
  nearly: ['SO close. i am sick. 😭', 'one. more. hit. 😭', 'pain. just pain. 😭', 'that health bar haunts me 😭', 'it was all going so well 😭'],
  lost: ['this does not end well 💀', 'bro was not ready 💀', 'it was all going so well 😭', 'dungeon 1, bro 0 💀', 'gone but not forgotten 🪦'],
  crushed: ['bro got FOLDED 💀', 'call an ambulance 💀', 'this does not end well 💀', 'that was personal 💀', 'bro got sent to the lobby 💀'],
};
/** The line for a day's clip. Each mood goes through its lines a day at a time, so clips close together don't share one. */
export const captionFor = (mood: Mood, date: string) => { const l = LINES[mood]; return l[Math.floor(Date.parse(`${date}T00:00:00Z`) / 864e5) % l.length]; };
