import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const src = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const start = src.indexOf('function exampleStem');
const end = src.indexOf('function senseBackHtml');
assert.ok(start >= 0 && end > start);
const sandbox = {
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
};
vm.createContext(sandbox);
vm.runInContext(src.slice(start, end) + '\nthis.highlightExampleHtml = highlightExampleHtml;', sandbox);
const hi = sandbox.highlightExampleHtml;

test('highlights the study word and leaves unmatched sentences unchanged', () => {
  assert.equal(hi('我有一个爱好。', '爱好'), '我有一个<mark class="study-word">爱好</mark>。');
  assert.equal(hi('今天天气很好。', '学校'), '今天天气很好。');
  assert.equal(hi('勉強する。', '勉強(する)'), '<mark class="study-word">勉強</mark>する。');
  assert.equal(hi('静かな部屋', '静か（な）'), '<mark class="study-word">静か</mark>な部屋');
  assert.equal(hi('I eat an apple.', 'Apple'), 'I eat an <mark class="study-word">apple</mark>.');
  assert.equal(hi('pineapple', 'apple'), 'pineapple');
});
