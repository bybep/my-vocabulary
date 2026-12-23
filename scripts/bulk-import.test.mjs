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

test('Japanese 3-column lines store furigana as reading', () => {
  const BulkImport = loadBulkImport();
  const { cards, errors } = BulkImport.parse('勉強|べんきょう|học\n水|みず|nước', { lang: 'ja' });
  assert.equal(errors.length, 0);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].front, '勉強');
  assert.equal(cards[0].pronunciation, 'べんきょう');
  assert.equal(cards[0].partOfSpeech, '');
  assert.equal(cards[0].back, 'học');
});

test('Japanese import still accepts 2-column and 4-column lines', () => {
  const BulkImport = loadBulkImport();
  const two = BulkImport.parse('水|nước', { lang: 'ja' }).cards[0];
  assert.equal(two.pronunciation, '');
  assert.equal(two.partOfSpeech, '');
  assert.equal(two.back, 'nước');
  const four = BulkImport.parse('勉強|n|べんきょう|học', { lang: 'ja' }).cards[0];
  assert.equal(four.partOfSpeech, 'noun');
  assert.equal(four.pronunciation, 'べんきょう');
  assert.equal(four.back, 'học');
});

test('marked example fields are removed before counting columns', () => {
  const BulkImport = loadBulkImport();
  const ja = BulkImport.parse('勉強|べんきょう|học|例:毎日勉強します。|訳：Tôi học mỗi ngày.', { lang: 'ja' }).cards[0];
  assert.equal(ja.pronunciation, 'べんきょう');
  assert.equal(ja.partOfSpeech, '');
  assert.equal(ja.back, 'học');
  assert.equal(ja.example, '毎日勉強します。');
  assert.equal(ja.exampleTranslation, 'Tôi học mỗi ngày.');
  assert.equal(ja.exampleSource, 'manual');
  const tab = BulkImport.parse('水\tみず\t nước\t例:水を飲む。\t訳:Uống nước.', { lang: 'ja' }).cards[0];
  assert.equal(tab.back, 'nước');
  assert.equal(tab.example, '水を飲む。');
  const csv = BulkImport.parse('hello,xin chào,"例:Hello, everyone.","訳:Xin chào, mọi người."', { lang: 'en' }).cards[0];
  assert.equal(csv.front, 'hello');
  assert.equal(csv.back, 'xin chào');
  assert.equal(csv.example, 'Hello, everyone.');
  assert.equal(csv.exampleTranslation, 'Xin chào, mọi người.');
});

test('non-Japanese 3-column lines still treat the middle value as POS', () => {
  const BulkImport = loadBulkImport();
  const pos = BulkImport.parse('hello|n|xin chào', { lang: 'en' }).cards[0];
  assert.equal(pos.partOfSpeech, 'noun');
  assert.equal(pos.pronunciation, '');
  const ipa = BulkImport.parse('hello|/həˈləʊ/|xin chào', { lang: 'en' }).cards[0];
  assert.equal(ipa.pronunciation, '/həˈləʊ/');
  assert.equal(ipa.partOfSpeech, '');
});

test('import keeps source line numbers and skips duplicate words', () => {
  const BulkImport = loadBulkImport();
  const parsed = BulkImport.parse('勉強|べんきょう|học\n\n水\n勉強|べんきょう|học lại', { lang: 'ja' });
  assert.equal(parsed.cards[0].line, 1);
  assert.equal(parsed.cards[1].line, 4);
  assert.equal(parsed.errors.length, 1);
  const split = BulkImport.splitDuplicates(parsed.cards, []);
  assert.equal(split.ready.length, 1);
  assert.equal(split.ready[0].front, '勉強');
  assert.equal(split.duplicates.length, 1);
});
