import test from 'node:test';
import assert from 'node:assert/strict';
import { authRedirectUrl, emailConfirmationStatus, parseAuthRedirect } from '../../src/app/auth-redirects.mjs';

test('registro web local usa el login de localhost:4200 aunque Site URL histórica sea otro puerto', () => {
  assert.equal(authRedirectUrl({ origin: 'http://localhost:3000', purpose: 'signup' }), 'http://localhost:4200/login');
  assert.equal(authRedirectUrl({ origin: 'http://localhost:4200', purpose: 'signup' }), 'http://localhost:4200/login');
});

test('registro Android usa el esquema declarado por Capacitor', () => {
  assert.equal(authRedirectUrl({ native: true, purpose: 'signup' }), 'com.exceptionops.robotics://login');
});

test('registro web de producción usa el origen actual sin inventar un dominio', () => {
  assert.equal(authRedirectUrl({ origin: 'https://robotics.example.org', purpose: 'signup' }), 'https://robotics.example.org/login');
});

test('confirmación web identifica código o sesión de signup en query/hash', () => {
  const pkce = parseAuthRedirect('https://robotics.example.org/login?code=one-time-code&type=signup');
  const implicit = parseAuthRedirect('https://robotics.example.org/login#access_token=access&refresh_token=refresh&type=signup');
  assert.equal(pkce?.isSignupConfirmation, true);
  assert.equal(implicit?.isSignupConfirmation, true);
});

test('confirmación Android procesa código, fragmento de sesión y token hash', () => {
  assert.equal(parseAuthRedirect('com.exceptionops.robotics://login?code=abc&type=signup')?.isSignupConfirmation, true);
  assert.equal(parseAuthRedirect('com.exceptionops.robotics://login#access_token=a&refresh_token=r&type=email')?.isSignupConfirmation, true);
  assert.equal(parseAuthRedirect('com.exceptionops.robotics://login?token_hash=hash&type=email')?.hasAuthPayload, true);
});

test('recuperación web conserva el retorno a la raíz del origen activo', () => {
  assert.equal(authRedirectUrl({ origin: 'http://localhost:4200', purpose: 'recovery' }), 'http://localhost:4200/');
  assert.equal(authRedirectUrl({ origin: 'https://robotics.example.org', purpose: 'recovery' }), 'https://robotics.example.org/');
});

test('recuperación Android conserva el deep link y se distingue de signup', () => {
  assert.equal(authRedirectUrl({ native: true, purpose: 'recovery' }), 'com.exceptionops.robotics://login');
  const parsed = parseAuthRedirect('com.exceptionops.robotics://login#access_token=a&refresh_token=r&type=recovery');
  assert.equal(parsed?.isRecovery, true);
  assert.equal(parsed?.isSignupConfirmation, false);
});

test('correo confirmado y aprobación administrativa son estados independientes', () => {
  assert.equal(emailConfirmationStatus(false), 'pending');
  assert.equal(emailConfirmationStatus(true), 'approved');
  assert.equal(emailConfirmationStatus(null), 'unverified');
});

test('un mismo deep link recibe una clave de deduplicación estable sin exponerlo', () => {
  const link = 'com.exceptionops.robotics://login?code=one-time-code&type=signup';
  const first = parseAuthRedirect(link);
  const repeated = parseAuthRedirect(link);
  assert.equal(first?.key, repeated?.key);
  assert.notEqual(first?.key, link);
});
