// The page footer carries the GitHub and Arena AI logos, each linking to its website.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('footer logos link to github.com and arena.ai', () => {
  const footer = /<footer class="credit">[\s\S]*?<\/footer>/.exec(html)[0];
  assert.ok(footer.includes('href="https://github.com"'), 'GitHub logo link');
  assert.ok(footer.includes('href="https://arena.ai"'), 'Arena AI logo link');
  assert.ok(footer.includes('<svg viewBox="0 0 24 24"'), 'inline GitHub mark (works offline)');
  assert.ok(footer.includes('src="data:image/png;base64,'), 'embedded Arena AI logo (works offline)');
  assert.ok(footer.includes('alt="Arena AI"'));
});
