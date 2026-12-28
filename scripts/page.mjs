// The whole game as one HTML page. Used by the site build (build.mjs) and the clip generator (clip.ts).
import { build } from 'esbuild';
import { readFileSync } from 'fs';
// Shared daily board Worker (worker/). Empty keeps the board local to each browser.
export const BOARD_API = process.env.BOARD_API ?? 'https://dunge-io-board.tomclucas99.workers.dev';
/** clip: include the clip generator's handle on the page (window.clip), and leave the board alone. */
export async function buildPage({ clip = false } = {}) {
  const r = await build({ entryPoints: ['src/main.ts'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020',
    define: { __BOARD_API__: JSON.stringify(clip ? '' : BOARD_API), __CLIP__: String(clip) } });
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  return { page: readFileSync('index.html', 'utf8').replace('/*BUNDLE*/', () => js), size: js.length };
}
