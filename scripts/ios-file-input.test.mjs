import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const picker = readFileSync(new URL('../js/image-picker.js', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../js/profile.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');

function fileInputTag(src, id) {
  const match = src.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`));
  assert.ok(match, `missing file input #${id}`);
  return match[0];
}

test('card image file input stays rendered for iPhone Safari', () => {
  const tag = fileInputTag(picker, 'imgFile');
  assert.equal(/\bhidden\b/.test(tag), false);
  assert.match(tag, /class="[^"]*image-file-input/);
  assert.match(tag, /accept="image\/\*"/);
  assert.doesNotMatch(picker, /fileInput\.addEventListener\('click'/);
  assert.match(picker, /fileInput\.onchange = async e => \{[\s\S]*e\.target\.value = ''/);
});

test('avatar file input stays rendered for iPhone Safari', () => {
  const tag = fileInputTag(profile, 'avatarFile');
  assert.equal(/\bhidden\b/.test(tag), false);
  assert.match(tag, /class="[^"]*image-file-input/);
  assert.match(tag, /accept="image\/\*"/);
  assert.doesNotMatch(profile, /avatarFile\?\.click\(\)/);
});

test('iPhone file inputs are invisible but still tappable', () => {
  const block = css.match(/\.image-file-input\s*\{[^}]+\}/);
  assert.ok(block, 'missing .image-file-input rule');
  assert.match(block[0], /opacity:\s*0/);
  assert.match(block[0], /position:\s*absolute/);
  assert.doesNotMatch(block[0], /display:\s*none/);
  assert.doesNotMatch(block[0], /pointer-events:\s*none/);
  assert.doesNotMatch(block[0], /visibility:\s*hidden/);
  assert.match(css, /\.image-file-btn\s*\{[^}]*position:\s*relative/);
});
