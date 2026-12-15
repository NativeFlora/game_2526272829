import { build } from 'esbuild';
// Shared daily board Worker (worker/). Empty keeps the board local to each browser.
const BOARD_API = 'https://dunge-io-board.tomclucas99.workers.dev';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'fs';
const r = await build({ entryPoints: ['src/main.ts'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020',
  define: { __BOARD_API__: JSON.stringify(process.env.BOARD_API ?? BOARD_API) } });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
mkdirSync('dist', { recursive: true });
const page = readFileSync('index.html', 'utf8').replace('/*BUNDLE*/', () => js);
writeFileSync('dist/index.html', page);
// GitHub Pages serves 404.html for any path it doesn't have, so short replay links (dunge.io/<code>) open the game,
// which reads the code from the path.
writeFileSync('dist/404.html', page);
// the door icon for browser tabs and home screens (assets/logo.png scaled up by scripts/logo.py)
for (const f of ['favicon.ico', 'favicon.png', 'apple-touch-icon.png']) copyFileSync(`assets/${f}`, `dist/${f}`);
console.log('dist/index.html', (js.length / 1024).toFixed(1) + 'KB');
