// Vs mode: two heroes play the same seeded day, and every room is the other hero. Five rounds; first to three wins.
// Pure and deterministic: both browsers compute every round from the same two sets of moves.
//
// Each round, both players shop (or visit the stranger), lock in, and fight each other with everything they carry
// (pvpFight in src/sim.ts). Win or lose, both then pick a reward as after a cleared room; a fallen hero is back at full HP.
import { Run, Build, Choice, newRun, buy, npcBuy, levelUp, choose, pvpFight, PvpResult } from './sim';

export const VS_ROUNDS = 5, VS_WINS = 3;

/** What each player sends: their class and every move up to their last locked-in round. */
export interface VsSide { name: string; cls: string; stages: Build[]; choices: Choice[] }

export interface VsMatchPlay {
  ra: Run; rb: Run;
  rounds: PvpResult[];
  wins: [number, number];
  /** The match is decided (someone has three wins, or five rounds are done). */
  over: boolean;
  /** Once over: 0 or 1 won, -1 a draw. */
  winner: 0 | 1 | -1;
}

/** A stop's moves: shop purchases before round 1, a stranger's offers after, and levels bought there. */
function stop(run: Run, st: Build, i: number): string {
  if (run.room === 0) { for (const id of [...st.items, ...st.skills]) if (!buy(run, id)) return `illegal purchase ${id}`; }
  else for (const key of st.npc ?? []) if (!npcBuy(run, key)) return `illegal npc action ${key}`;
  for (let k = 0; k < (st.lv ?? 0); k++) if (!levelUp(run, false)) return 'illegal level up';
  run.stages[i].lv = st.lv;
  return '';
}

/** Play the match through `fought` rounds. After the last one, each side's reward and next stop are applied
 *  if that side has made them (so a player's own run comes back as it stands). */
export function vsPlay(date: string, A: VsSide, B: VsSide, fought: number): VsMatchPlay | string {
  const ra = newRun(date, A.cls), rb = newRun(date, B.cls);
  if (ra.cls !== A.cls || rb.cls !== B.cls) return 'bad class';
  if (!ra.day.classes.some(c => c.id === A.cls) || !rb.day.classes.some(c => c.id === B.cls)) return 'class not offered today';
  const rounds: PvpResult[] = [], wins: [number, number] = [0, 0];
  const after = (run: Run, s: VsSide, i: number) => { // reward for round i+1, then the stop before round i+2
    if (s.choices[i] === undefined) return '';
    choose(run, s.choices[i]);
    return s.stages[i + 1] ? stop(run, s.stages[i + 1], i + 1) : '';
  };
  if (A.stages[0]) { const e = stop(ra, A.stages[0], 0); if (e) return `${A.name}: ${e}`; }
  if (B.stages[0]) { const e = stop(rb, B.stages[0], 0); if (e) return `${B.name}: ${e}`; }
  for (let i = 0; i < fought; i++) {
    if (!A.stages[i] || !B.stages[i]) return 'a round is missing its build';
    if (i > 0 && (A.choices[i - 1] === undefined || B.choices[i - 1] === undefined)) return 'a round is missing its reward';
    const r = pvpFight(ra, rb, A.name, B.name);
    rounds.push(r);
    if (r.winner !== -1) wins[r.winner]++;
    if (wins[0] >= VS_WINS || wins[1] >= VS_WINS) break;
    const ea = after(ra, A, i), eb = after(rb, B, i);
    if (ea) return `${A.name}: ${ea}`;
    if (eb) return `${B.name}: ${eb}`;
  }
  const over = wins[0] >= VS_WINS || wins[1] >= VS_WINS || rounds.length >= VS_ROUNDS;
  return { ra, rb, rounds, wins, over, winner: wins[0] === wins[1] ? -1 : wins[0] > wins[1] ? 0 : 1 };
}
