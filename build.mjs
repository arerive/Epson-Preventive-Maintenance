// Makes private/ArifPM.html: one offline file with the app, fonts and your machine list inside.
// Usage: node build.mjs            (reads private/machines.csv if it exists)
import { readFileSync as read, writeFileSync, existsSync, mkdirSync } from 'node:fs';
const seed = 'private/machines.csv';
const css = read('src/styles.css', 'utf8').replace(/url\("\.\.\/(fonts\/[^"]+)"\)/g, (_, f) => `url("data:font/woff2;base64,${read(f).toString('base64')}")`);
let html = read('index.html', 'utf8')
  .replace('<link rel="stylesheet" href="src/styles.css">', () => `<style>${css}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>${read(f, 'utf8')}</script>`);
if (existsSync(seed)) html = html.replace('<!--SEED-->', () => `<script>window.PM_SEED = ${JSON.stringify(read(seed, 'utf8')).replace(/</g, '\\u003c')};</script>`);
mkdirSync('private', { recursive: true });
writeFileSync('private/ArifPM.html', html);
console.log(`private/ArifPM.html  ${Math.round(html.length / 1024)} KB  ${existsSync(seed) ? 'with machine list' : 'no machine list'}`);
