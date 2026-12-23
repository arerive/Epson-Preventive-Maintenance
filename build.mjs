// Makes private/ArifPM.html: one offline file with the app and the locked database inside.
// Usage: node build.mjs            (run save-database.mjs first)
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs';
const css = read('src/styles.css', 'utf8');
let html = read('index.html', 'utf8').replace(/\?v=\d+"/g, '"')
  .replace('<link rel="stylesheet" href="src/styles.css">', () => `<style>${css}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>${read(f, 'utf8')}</script>`);
html = html.replace('<!--DATABASE-->', () => `<script>window.PM_BOX = ${read('data/database.json', 'utf8')};</script>`);
mkdirSync('private', { recursive: true });
writeFileSync('private/ArifPM.html', html);
console.log(`private/ArifPM.html  ${Math.round(html.length / 1024)} KB`);
