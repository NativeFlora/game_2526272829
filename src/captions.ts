// The meme captions over a clip (scripts/clip.ts), picked by how the fights really went. Only the clip page uses these.
import type { Exchange } from './exchanges';

/** How a room went for the hero, from barely scratched to dead. */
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
const TENSE = ['wait for the last hit 👀', 'do NOT blink 👀', 'watch the health bar 👀', 'my heart cannot take this 😭', 'this got WAY too close 😰'];
const CALM = ['watch how fast this ends 👀', 'someone check on the enemy 💀', 'this was not a fair fight 💀', 'they picked the wrong hero 😤'];
const DOOM = ['this does not end well 💀', 'it was all going so well 😭', 'wait for it 💀', 'watch the health bar 💀'];
/** Over the opening fight, before it is decided. */
const HOOK: Record<Mood, string[]> = {
  untouched: CALM, easy: CALM, fine: ['one run a day. no retries. 😤', 'wait for the last hit 👀', 'last room. no pressure. 😤', 'do NOT blink 👀'],
  close: TENSE, clutch: TENSE, revived: ['wait for the comeback 👀', 'it is NOT over 👀', 'do NOT scroll yet 👀'], nearly: DOOM, lost: DOOM, crushed: DOOM,
};
/** Once the opening fight is decided. */
const FINALE: Record<Mood, string[]> = {
  untouched: ['bro never saw it coming 💀', 'not a single scratch 🥱', 'did not even get touched 💀', 'zero damage. ZERO. 💀'],
  easy: ['bro never saw it coming 💀', 'light work 🥱', 'that was just disrespectful 💀', 'bro got sent home 💀', 'delete the dungeon 💀'],
  fine: ['and THAT is how you do it 😤', 'built different 😤', 'cooked. absolutely cooked. 🔥', 'the build was the cheat code 🔥'],
  close: ['had us in the first half 😅', 'never in doubt (lying) 😅', 'heart rate: 180 💓', 'too close. WAY too close. 😰'],
  clutch: ['HOW is bro still alive 😭', 'survived on pure vibes 😭', 'one more hit and it was over 😭', 'clutch of the century 🔥'],
  revived: ['bro said "not today" 💀', 'death was just a suggestion 💀', 'literally came back for this 🔥'],
  nearly: ['SO close. i am sick. 😭', 'one. more. hit. 😭', 'pain. just pain. 😭', 'that health bar haunts me 😭'],
  lost: ['bro was not ready 💀', 'and that is the run 💀', 'dungeon 1, bro 0 💀', 'gone but not forgotten 🪦'],
  crushed: ['bro got FOLDED 💀', 'call an ambulance 💀', 'that was personal 💀', 'bro got sent to the lobby 💀'],
};
/** After each room on the way there. */
const ROOM: Record<Mood, string[]> = {
  untouched: ['not a scratch 🥱', 'too easy 🥱', 'they never stood a chance 💀', 'didn\'t even flinch 😤', 'free loot 💰'],
  easy: ['light work 🥱', 'next. 🥱', 'bro is speedrunning 🏃', 'barely a warm up 😤', 'who sent these guys 💀'],
  fine: ['bro is cooking 🔥', 'ok the build is working 🔥', 'keep it moving 🏃', 'took a few, gave back more 😤', 'we stay calm 😤'],
  close: ['ok that one hurt 😅', 'getting a little sweaty 😅', 'someone find a potion 😰', 'we do not talk about that one 😅'],
  clutch: ['HOW did that work 😭', 'bro is living on a prayer 😭', 'that was almost the video 💀'],
  revived: ['died. got better. 💀', 'back from the dead?? 💀', 'nope. not done yet. 😤'],
  nearly: [], lost: ['down but not out 💀', 'died and went shopping 💀'], crushed: [],
};
/** As a room begins, so the last room's verdict doesn't hang over this one. */
const NEXT = ['next victims 👀', 'and another one 🔥', 'here we go again 😤', 'deeper we go 👀', 'run it back 🔥', 'who wants some 😤'];
/** When the hero is nearly dead, mid-fight. */
const LOW = ['bro is COOKED 😭', 'uh oh 😰', 'this is fine 🔥', 'one sneeze from death 😭', 'chat is this bad 😰'];
const SHOP = ['step 1: go shopping 💰', 'the shopping list 👇', 'remember this build 👇', 'guess how far this build got 👇', 'rate the build 1-10 👇'];
const LOOP = ['now for the last room 👀', 'and then THIS happened 👀', 'one room left... 👀', 'which brings us to this 👀'];

/** One clip's captions: the same run always gets the same ones, and none shows twice. */
export function captions(seed: string) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0;
  const used = new Set<string>();
  let looped = false;
  /** Null once a mood has nothing new to say: the last caption stays up. */
  const pick = (from: string[]) => {
    const left = from.filter(x => !used.has(x)); if (!left.length) return null;
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const x = left[(n >>> 16) % left.length]; used.add(x); return x;
  };
  return {
    hook: (m: Mood) => pick(HOOK[m]), finale: (m: Mood) => pick(FINALE[m]), shop: () => pick(SHOP), low: () => pick(LOW), next: () => pick(NEXT),
    loop: () => { if (looped) return null; looped = true; return pick(LOOP); },
    room: (m: Mood) => pick(ROOM[m].length ? ROOM[m] : ROOM.lost),
  };
}
export const allCaptions = () => [HOOK, FINALE, ROOM].flatMap(x => Object.values(x).flat()).concat(NEXT, LOW, SHOP, LOOP);
