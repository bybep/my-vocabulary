import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

function loadBulkImport() {
  const src = readFileSync(new URL('../js/bulk-import.js', import.meta.url), 'utf8');
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.BulkImport = BulkImport;', ctx);
  return ctx.BulkImport;
}

test('bulk import allows 500 words and rejects 501', () => {
  const BulkImport = loadBulkImport();
  assert.equal(BulkImport.LIMIT, 500);
  assert.equal(BulkImport.check(500).ok, true);
  assert.equal(BulkImport.check(501).ok, false);
  assert.equal(BulkImport.check(501).limit, 500);
  assert.equal(BulkImport.check(0).ok, true);
});
