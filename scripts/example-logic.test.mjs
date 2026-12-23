import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJmdictExamples,
  rankJmdictExamples,
  tatoebaJapaneseQuery,
  sentenceMatchesTerm,
  aiDailyLimit,
  exampleCreditText
} from './example-logic.mjs';

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<JMdict>
<entry>
<ent_seq>1358280</ent_seq>
<k_ele><keb>猫</keb></k_ele>
<r_ele><reb>ねこ</reb></r_ele>
<sense>
<pos>&n;</pos>
<gloss>cat</gloss>
<example>
<ex_srce exsrc_type="tat">12345</ex_srce>
<ex_text>猫</ex_text>
<ex_sent xml:lang="jpn">猫が好きです。</ex_sent>
<ex_sent xml:lang="eng">I like cats.</ex_sent>
</example>
</sense>
<sense>
<pos>&n;</pos>
<gloss>shamisen</gloss>
</sense>
</entry>
<entry>
<ent_seq>999</ent_seq>
<r_ele><reb>ありがとう</reb></r_ele>
<sense>
<pos>&int;</pos>
<gloss>thank you</gloss>
<example>
<ex_srce exsrc_type="tat">88</ex_srce>
<ex_text>ありがとう</ex_text>
<ex_sent xml:lang="jpn">手伝ってくれてありがとう。</ex_sent>
<ex_sent xml:lang="eng">Thank you for helping me.</ex_sent>
</example>
</sense>
</entry>
</JMdict>`;

test('parseJmdictExamples keeps only example fields needed for lookup', () => {
  const rows = parseJmdictExamples(SAMPLE);
  assert.equal(rows.length, 2);
  const cat = rows.find((r) => r.entSeq === '1358280');
  assert.deepEqual(cat.forms, ['猫', 'ねこ']);
  assert.deepEqual(cat.readings, ['ねこ']);
  assert.equal(cat.sentence, '猫が好きです。');
  assert.equal(cat.sentenceEn, 'I like cats.');
  assert.equal(cat.gloss, 'cat');
  assert.equal(cat.pos, 'noun');
  assert.equal(cat.tatoebaId, '12345');
  assert.equal(cat.surface, '猫');
  assert.equal('meaningVi' in cat, false);
});

test('rankJmdictExamples matches term, reading, and meaning, then prefers short sentences', () => {
  const rows = [
    { forms: ['猫', 'ねこ'], readings: ['ねこ'], gloss: 'cat', pos: 'noun', sentence: 'その猫はとても大きくて黒い猫でした。', sentenceEn: 'long', tatoebaId: '1', charLen: 18 },
    { forms: ['猫', 'ねこ'], readings: ['ねこ'], gloss: 'cat', pos: 'noun', sentence: '猫が好きです。', sentenceEn: 'I like cats.', tatoebaId: '2', charLen: 7 },
    { forms: ['猫', 'ねこ'], readings: ['ねこ'], gloss: 'shamisen', pos: 'noun', sentence: '猫を弾く。', sentenceEn: 'play', tatoebaId: '3', charLen: 5 },
    { forms: ['犬', 'いぬ'], readings: ['いぬ'], gloss: 'dog', pos: 'noun', sentence: '犬がいる。', sentenceEn: 'dog', tatoebaId: '4', charLen: 5 }
  ];
  const hits = rankJmdictExamples(rows, { term: '猫', reading: 'ねこ', meaningEn: 'cat', pos: 'noun' });
  assert.equal(hits.length, 3);
  assert.equal(hits[0].tatoebaId, '2');
  assert.equal(hits.some((h) => h.tatoebaId === '4'), false);
});

test('rankJmdictExamples drops a different reading of the same kanji', () => {
  const rows = [
    { forms: ['辛い', 'からい'], readings: ['からい'], gloss: 'spicy', pos: 'adjective', sentence: 'このカレーは辛い。', sentenceEn: 'spicy', tatoebaId: '1', charLen: 9 },
    { forms: ['辛い', 'つらい'], readings: ['つらい'], gloss: 'painful', pos: 'adjective', sentence: '別れは辛い。', sentenceEn: 'painful', tatoebaId: '2', charLen: 6 }
  ];
  const hits = rankJmdictExamples(rows, { term: '辛い', reading: 'からい', meaningEn: 'spicy' });
  assert.deepEqual(hits.map((h) => h.tatoebaId), ['1']);
});

test('tatoebaJapaneseQuery quotes the term and can require the reading', () => {
  assert.equal(tatoebaJapaneseQuery('猫', ''), '"猫"');
  assert.equal(tatoebaJapaneseQuery('猫', 'ねこ'), '@text "猫" @transcription ねこ');
});

test('sentenceMatchesTerm requires the term or reading to appear', () => {
  assert.equal(sentenceMatchesTerm('猫が好きです。', '猫', 'ねこ'), true);
  assert.equal(sentenceMatchesTerm('犬が好きです。', '猫', 'ねこ'), false);
});

test('aiDailyLimit is 20 for signed-in users and 5 for guests', () => {
  assert.equal(aiDailyLimit(true), 20);
  assert.equal(aiDailyLimit(false), 5);
});

test('exampleCreditText labels AI sentences and keeps corpus credit', () => {
  assert.match(exampleCreditText({ source: 'ai' }, 'vi'), /AI tạo, cần kiểm tra/);
  assert.match(exampleCreditText({ source: 'jmdict', tatoebaId: '12345' }, 'vi'), /JMdict/);
  assert.match(exampleCreditText({ source: 'tatoeba', owner: 'tommy', license: 'CC BY 2.0 FR' }, 'en'), /Tatoeba/);
  assert.match(exampleCreditText({ source: 'jmdict', translationAi: true }, 'vi'), /AI tạo, cần kiểm tra/);
});
