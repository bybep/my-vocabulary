import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const picker = readFileSync(new URL('../js/image-picker.js', import.meta.url), 'utf8');
const i18n = readFileSync(new URL('../js/i18n.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');

test('image picker has a paste action separate from device upload', () => {
  assert.match(picker, /id="imgPaste"/);
  assert.match(picker, /id="imgPasteZone"/);
  assert.match(picker, /id="imgFile"/);
  assert.match(picker, /addEventListener\('paste'/);
  assert.match(picker, /clipboardData/);
  assert.doesNotMatch(picker, /imgPaste[\s\S]{0,80}imgFile\.click/);
});

test('keyword search button sits beside the keyword field', () => {
  assert.match(css, /\.image-picker \.input-with-btn\s*\{[^}]*display:\s*flex/);
  assert.match(css, /\.image-picker \.input-with-btn input\s*\{[^}]*flex:\s*1/);
});

test('upload and paste buttons stay aligned inside the modal', () => {
  assert.match(css, /\.modal \.image-file-btn\s*\{[^}]*display:\s*inline-flex/);
  assert.match(css, /\.modal \.image-file-btn\s*\{[^}]*margin:\s*0/);
  assert.match(css, /\.modal \.image-file-btn > \.image-file-input\s*\{[^}]*margin:\s*0/);
});

test('paste labels exist in English, Vietnamese, and Japanese', () => {
  assert.match(i18n, /imagePaste: 'Paste image'/);
  assert.match(i18n, /imagePaste: 'Dán ảnh'/);
  assert.match(i18n, /imagePaste: '画像を貼り付け'/);
});
