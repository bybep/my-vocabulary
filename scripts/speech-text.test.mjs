import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const src = readFileSync(new URL('../js/speech.js', import.meta.url), 'utf8');
const sandbox = { console, localStorage: { getItem() { return null; }, setItem() {} } };
vm.createContext(sandbox);
vm.runInContext(src + '\nthis.Speech = Speech;', sandbox);
const Speech = sandbox.Speech;

test('strips parentheses and keeps the inner reading cue', () => {
  assert.equal(Speech.stripParens('絶望(する)'), '絶望する');
  assert.equal(Speech.stripParens('優位（な）'), '優位な');
  assert.equal(Speech.stripParens('こうしん(する)'), 'こうしんする');
});

test('speaks kanji by default and furigana when a word has several readings', () => {
  assert.equal(Speech.wordText({ term: '学校', reading: 'がっこう', multi: false }), '学校');
  assert.equal(Speech.wordText({ term: '絶望(する)', reading: 'ぜつぼう(する)', multi: false }), '絶望する');
  assert.equal(Speech.wordText({ term: '水', reading: 'みず', multi: true }), 'みず');
  assert.equal(Speech.wordText({ term: '生', reading: 'なま／せい', multi: false }), 'なま、せい');
  assert.equal(Speech.exampleText({ example: '水を飲む。', exampleReading: 'みずをのむ。', multi: false }), '水を飲む。');
});

test('Chinese and English speech uses the word or sentence, not pinyin or IPA', () => {
  assert.equal(Speech.spokenWord({ term: '学校', reading: 'がっこう' }, 'ja'), '学校');
  assert.equal(Speech.spokenWord({ term: '爱好', reading: 'àihào' }, 'zh'), '爱好');
  assert.equal(Speech.spokenWord({ term: 'hello', reading: '/həˈləʊ/' }, 'en'), 'hello');
  assert.equal(Speech.spokenWord({ reading: 'àihào' }, 'zh'), '');
  assert.equal(Speech.spokenExample({ example: '我爱好打篮球。', exampleReading: 'Wǒ àihào dǎ lánqiú' }), '我爱好打篮球。');
  assert.equal(Speech.spokenExample({ example: '水を飲む。', exampleReading: 'みずをのむ。' }), '水を飲む。');
});

test('Mandarin picker prefers zh-CN and ignores zh-HK', () => {
  const voices = [
    { name: 'Sin-Ji', lang: 'zh-HK' },
    { name: 'Huihui', lang: 'zh-CN' },
    { name: 'Mei-Jia', lang: 'zh-TW' }
  ];
  assert.equal(Speech.pickMandarinVoice(voices).lang, 'zh-CN');
  assert.equal(Speech.pickMandarinVoice(voices.filter(v => v.lang !== 'zh-CN')), null);
});

test('English picker uses the chosen accent', () => {
  const voices = [
    { name: 'Zira', lang: 'en-US' },
    { name: 'Hazel', lang: 'en-GB' }
  ];
  assert.equal(Speech.pickEnglishVoice(voices, 'en-US').name, 'Zira');
  assert.equal(Speech.pickEnglishVoice(voices, 'en-GB').name, 'Hazel');
  assert.equal(Speech.pickEnglishVoice([{ name: 'Hazel', lang: 'en-GB' }], 'en-US'), null);
});
