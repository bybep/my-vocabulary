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

test('bulk import allows more than 500 words and batches them', () => {
  const BulkImport = loadBulkImport();
  assert.equal(BulkImport.LIMIT, 500);
  assert.equal(BulkImport.check(500).ok, true);
  assert.equal(BulkImport.check(501).ok, true);
  assert.equal(BulkImport.check(501).batched, true);
  assert.equal(BulkImport.check(0).ok, true);
});

test('Chinese sheet groups merged STT rows and pairs multi-line cells', () => {
  const BulkImport = loadBulkImport();
  const header = ['STT', 'Từ tiếng trung', 'Phiên âm', 'Loại từ', 'Nghĩa tiếng việt', 'Đặt câu', 'Phiên âm câu', 'Nghĩa của câu'];
  const grid = [
    header,
    ['PHẦN 1'],
    ['1', '爱', '/ài/', 'Động từ', 'Yêu; thương; yêu quý', '爸爸爱妈妈。\n我爱你。', '/Bàba ài māma/\n/Wǒ ài nǐ/', 'Ba yêu mẹ.\nTôi yêu bạn.'],
    ['2', '爱好', '/àihào/', 'Động từ', 'Yêu thích; yêu chuộng', '我爱好打篮球。', '/Wǒ àihào dǎ lánqiú/', 'Tôi thích chơi bóng rổ.'],
    ['2', '爱好', '/àihào/', 'Danh từ', 'Sở thích', '我的爱好是听音乐。', '/Wǒ de àihào shì tīng yīnyuè/', 'Sở thích của tôi là nghe nhạc.'],
    ['3', '好', '/hǎo/', 'Tính từ', 'Tốt; hay\nTốt / hay', '他买了八个苹果。\n他是我的爸爸。', '/Tā mǎi le bā gè píngguǒ/\n/Tā shì wǒ de bàba/', 'Anh ấy đã mua tám quả táo.\nÔng ấy là ba của tôi.'],
    ['', '', '', '', '', '', '', ''],
    ['4', '', '/x/', 'Động từ', 'thiếu từ', '', '', '']
  ];
  const merges = [
    { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } },
    { s: { r: 3, c: 1 }, e: { r: 4, c: 1 } },
    { s: { r: 3, c: 2 }, e: { r: 4, c: 2 } }
  ];
  assert.equal(BulkImport.guessHeaderRow(grid), 0);
  const map = BulkImport.guessMap(header);
  assert.equal(map.term, 1);
  assert.equal(map.reading, 2);
  assert.equal(map.exampleReading, 6);
  assert.equal(map.exampleVi, 7);
  const parsed = BulkImport.parseSheet(grid, { merges });
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.cards.length, 3);
  assert.equal(parsed.cards[0].front, '爱');
  assert.equal(parsed.cards[0].pronunciation, 'ài');
  assert.equal(parsed.cards[0].senses.length, 2);
  assert.equal(parsed.cards[0].senses[1].example, '我爱你。');
  assert.equal(parsed.cards[0].senses[1].exampleReading, 'Wǒ ài nǐ');
  assert.equal(parsed.cards[1].front, '爱好');
  assert.equal(parsed.cards[1].senses.length, 2);
  assert.equal(parsed.cards[1].senses[0].pos, 'Động từ');
  assert.equal(parsed.cards[1].senses[1].pos, 'Danh từ');
  assert.equal(parsed.cards[1].senses[1].meaning, 'Sở thích');
  assert.equal(parsed.cards[2].senses.length, 2);
  assert.equal(parsed.cards[2].senses[0].meaning, 'Tốt; hay');
  assert.equal(parsed.cards[2].senses[1].exampleVi, 'Ông ấy là ba của tôi.');
  assert.equal(parsed.cards[0].notes, 'PHẦN 1');
  assert.equal(BulkImport.stripReading('/ài/'), 'ài');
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

test('Chinese 3-column lines store pinyin as reading', () => {
  const BulkImport = loadBulkImport();
  const { cards, errors } = BulkImport.parse('学习|xuéxí|học\n学习|học', { lang: 'zh' });
  assert.equal(errors.length, 0);
  assert.equal(cards[0].front, '学习');
  assert.equal(cards[0].pronunciation, 'xuéxí');
  assert.equal(cards[0].partOfSpeech, '');
  assert.equal(cards[0].back, 'học');
  assert.equal(cards[1].pronunciation, '');
  assert.equal(cards[1].back, 'học');
  const four = BulkImport.parse('学习|v|xuéxí|học', { lang: 'zh-CN' }).cards[0];
  assert.equal(four.partOfSpeech, 'verb');
  assert.equal(four.pronunciation, 'xuéxí');
  const tab = BulkImport.parse('学习\txuéxí\thọc', { lang: 'zh' }).cards[0];
  assert.equal(tab.pronunciation, 'xuéxí');
});

test('Chinese import accepts 译 and 訳 translation markers', () => {
  const BulkImport = loadBulkImport();
  const yi = BulkImport.parse('学习|xuéxí|học|例:我喜欢学习中文。|译:Tôi thích học tiếng Trung.', { lang: 'zh' }).cards[0];
  assert.equal(yi.example, '我喜欢学习中文。');
  assert.equal(yi.exampleTranslation, 'Tôi thích học tiếng Trung.');
  const yaku = BulkImport.parse('学习|xuéxí|học|例：我喜欢学习中文。|訳：Tôi thích học tiếng Trung.', { lang: 'zh' }).cards[0];
  assert.equal(yaku.exampleTranslation, 'Tôi thích học tiếng Trung.');
  assert.equal(BulkImport.ui('zh').sampleCopy.includes('学习|xuéxí|học'), true);
  assert.equal(BulkImport.ui('ja').sampleCopy.startsWith('勉強|べんきょう|học'), true);
  assert.equal(BulkImport.ui('en').sampleCopy.startsWith('hello|xin chào'), true);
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
