import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const storage = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');
const i18n = readFileSync(new URL('../js/i18n.js', import.meta.url), 'utf8');

test('forgot password sends a Supabase recovery link without a hash route', () => {
  assert.match(storage, /resetPasswordForEmail/);
  assert.match(storage, /recovery=1/);
  assert.doesNotMatch(storage, /#\/login/);
  assert.doesNotMatch(storage, /action:\s*'request'/);
  assert.match(app, /PASSWORD_RECOVERY|isPasswordRecovery/);
  assert.match(app, /showRecoveryPasswordScreen|setNewPasswordTitle/);
});

test('recovery link copy tells the user to open the email link and create a new password', () => {
  assert.match(i18n, /resetHint: 'Enter your email and we will send a link/);
  assert.match(i18n, /resetHint: 'Nhập email để nhận link/);
  assert.match(i18n, /resetHint: 'メールを入力すると、新しいパスワードを作成するリンク/);
  assert.match(i18n, /sendReset: 'Send reset link'/);
  assert.match(i18n, /sendReset: 'Gửi link đặt lại'/);
  assert.match(i18n, /resetLinkInvalid:/);
  assert.match(i18n, /setNewPasswordHint: 'Open the link from your email/);
  assert.match(i18n, /setNewPasswordHint: 'Bạn đã mở link trong email/);
});

test('PKCE verifier stays available when the email link opens a new tab', () => {
  assert.match(storage, /code-verifier/);
  assert.match(storage, /localStorage/);
});
