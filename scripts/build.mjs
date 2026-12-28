import { writeFileSync, mkdirSync, copyFileSync } from 'fs';
import { buildPage } from './page.mjs';
const { page, size } = await buildPage();
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', page);
// GitHub Pages serves 404.html for any path it doesn't have, so short replay links (dunge.io/<code>) open the game,
// which reads the code from the path.
writeFileSync('dist/404.html', page);
// the door icon for browser tabs and home screens (assets/logo.png scaled up by scripts/logo.py)
for (const f of ['favicon.ico', 'favicon.png', 'apple-touch-icon.png']) copyFileSync(`assets/${f}`, `dist/${f}`);
console.log('dist/index.html', (size / 1024).toFixed(1) + 'KB');
