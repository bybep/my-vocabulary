import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');

test('login and signup screens show the site brand and switch from the bottom link', () => {
  const start = app.indexOf('function authScreen');
  const end = app.indexOf('function showForgotPassword');
  const src = app.slice(start, end);
  assert.match(src, /auth-brand/);
  assert.match(src, /My Vocabulary/);
  assert.match(src, /I18n\.t\('logIn'\)/);
  assert.match(src, /I18n\.t\('signUp'\)/);
  assert.doesNotMatch(src, /role="tablist"/);
  assert.match(src, /data-mode="signup"/);
  assert.match(src, /data-mode="login"/);
});
