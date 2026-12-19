// Prints every item, skill, spell and boon description, for proofreading: npm run descs
import { ITEMS, SKILLS } from '../src/data';
import { BOONS } from '../src/npc';
for (const [t, ms] of [['ITEMS', ITEMS], ['SKILLS', SKILLS], ['BOONS', BOONS.filter(b => !/^lv\d+$/.test(b.id))]] as const) {
  console.log(`\n== ${t} ==`);
  for (const m of ms) console.log(`${m.name} [${m.id}]\n  ${m.desc.split('\n').join('\n  ')}`);
}
