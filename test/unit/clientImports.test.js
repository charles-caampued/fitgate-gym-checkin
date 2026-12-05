import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Browser scripts are not run by the test suite, so a missing export only shows up as a
// frozen page. This checks every named import between public/js files.
const dir = path.join(import.meta.dirname, '..', '..', 'public', 'js');

test('every named import in public/js points at an export that exists', () => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const [, names, target] of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/([^']+)'/g)) {
      assert.ok(files.includes(target), `${file} imports missing file ${target}`);
      const out = fs.readFileSync(path.join(dir, target), 'utf8');
      for (const name of names.split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
        const exported = new RegExp(`export\\s+(?:async\\s+)?(?:function|class|const|let)\\s+${name}\\b|export\\s*\\{[^}]*\\b${name}\\b`).test(out);
        assert.ok(exported, `${file} imports { ${name} } but ${target} does not export it`);
      }
    }
  }
});
