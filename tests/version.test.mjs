import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('every page agrees on the version and lists every code file', () => {
  const v = JSON.parse(read('version.json')).v, code = readdirSync(new URL('../js', import.meta.url)).map(f => f.replace('.js', '')).filter(f => f !== 'detect-worker').sort();
  for (const page of ['index.html', 'check.html']) {
    const html = read(page);
    assert.equal(html.match(/here = '(\w+)'/)[1], v);
    assert.equal(html.match(/style\.css\?v=(\w+)/)[1], v);
    assert.deepEqual(html.match(/files = '([^']+)'/)[1].split(' ').sort(), code);
  }
  assert.match(read('index.html'), new RegExp('>Version ' + v + '<'));
});
