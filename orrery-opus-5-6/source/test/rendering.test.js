// Regression tests for two bugs patched after the original run (see ../../PROVENANCE.md).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { Ruler } from '../src/ui/ruler.js';

const SCENE = new URL('../src/scene/', import.meta.url);

test('no shader raises an unguarded "1.0 - varying" to a power (NaN floods the bloom pass)', () => {
  for (const file of readdirSync(SCENE)) {
    const found = readFileSync(new URL(file, SCENE), 'utf8').match(/pow\(\s*1\.0\s*-\s*v[A-Z][\w.]*/g);
    assert.equal(found, null, `${file}: ${found}`);
  }
});

test('the ruler marker is positioned with translate, which the hover scale does not multiply', () => {
  const thumb = { style: {} };
  Ruler.prototype.place.call({ thumb, position: 0.6, width: 620 });
  assert.equal(thumb.style.translate, '372px');
  assert.equal(thumb.style.transform, undefined);
});
