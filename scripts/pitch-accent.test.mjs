import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const src = readFileSync(new URL('../js/pitch.js', import.meta.url), 'utf8');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(src + '\nthis.Pitch = Pitch;', sandbox);
const Pitch = sandbox.Pitch;

const dict = Pitch.buildIndex([
  '有り難う\tありがとう\t2',
  '有難う\tありがとう\t2',
  '水\tみず\t0',
  '水\tすい\t1',
  '勉強\tべんきょう\t0',
  '静か\tしずか\t1',
  '学校\tがっこう\t0',
  '同音\tどうおん\t1',
  '銅音\tどうおん\t0'
].join('\n'));

test('morae keep small kana with the previous sound and split っ ん ー', () => {
  assert.equal(Pitch.morae('がっこう').join('|'), 'が|っ|こ|う');
  assert.equal(Pitch.morae('キャット').join('|'), 'キャ|ッ|ト');
  assert.equal(Pitch.morae('コーヒー').join('|'), 'コ|ー|ヒ|ー');
  assert.equal(Pitch.morae('ちょっと').join('|'), 'ちょ|っ|と');
});

test('pitch contour follows heiban, atamadaka, and numbered drop', () => {
  assert.equal(Pitch.pitchHighs(4, 0).join(','), 'false,true,true,true');
  assert.equal(Pitch.pitchHighs(3, 1).join(','), 'true,false,false');
  assert.equal(Pitch.pitchHighs(4, 2).join(','), 'false,true,false,false');
  assert.equal(Pitch.pitchHighs(2, 3), null);
});

test('lookup needs the word and reading, strips (する)/(な), and does not guess conflicts', () => {
  assert.equal(Pitch.lookupIn(dict, '水', 'みず').join(','), '0');
  assert.equal(Pitch.lookupIn(dict, '勉強(する)', 'べんきょうする').join(','), '0');
  assert.equal(Pitch.lookupIn(dict, '勉強(する)', 'べんきょう(する)').join(','), '0');
  assert.equal(Pitch.lookupIn(dict, '静か（な）', 'しずかな').join(','), '1');
  assert.equal(Pitch.lookupIn(dict, 'ありがとう', 'ありがとう').join(','), '2');
  assert.equal(Pitch.lookupIn(dict, '水', 'みずうみ'), null);
  assert.equal(Pitch.lookupIn(dict, 'どうおん', 'どうおん'), null);
  assert.equal(Pitch.lookupIn(dict, '未知', 'みち'), null);
});

test('manual pitch input accepts several numbers and rejects other text', () => {
  assert.equal(Pitch.parseInput('0, 2').join(','), '0,2');
  assert.equal(Pitch.parseInput('[1]').join(','), '1');
  assert.equal(Pitch.parseInput(''), null);
  assert.equal(Pitch.parseInput('cao'), undefined);
});

test('render draws mora marks and the accent number, or nothing when missing', () => {
  const html = Pitch.render('みず', [0]);
  assert.match(html, /pitch-mora lo/);
  assert.match(html, /pitch-mora hi"/);
  assert.doesNotMatch(html, /drop/);
  assert.match(html, /\[0\]/);
  assert.match(Pitch.render('ありがとう', [2]), /drop/);
  assert.equal(Pitch.render('みず', null), '');
});
