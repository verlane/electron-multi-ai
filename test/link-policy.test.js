const test = require('node:test');
const assert = require('node:assert/strict');
const { isAuthUrl, isSameHost, isSafeExternalUrl } = require('../src/link-policy.js');

test('isAuthUrl allows Google and other identity hosts on https', () => {
  assert.equal(isAuthUrl('https://accounts.google.com/o/oauth2/v2/auth?client_id=x'), true);
  assert.equal(isAuthUrl('https://auth.openai.com/authorize'), true);
  assert.equal(isAuthUrl('https://accounts.x.ai/sign-in'), true);
});

test('isAuthUrl limits X/Twitter to login and OAuth paths', () => {
  assert.equal(isAuthUrl('https://x.com/i/oauth2/authorize?client_id=x'), true);
  assert.equal(isAuthUrl('https://x.com/i/flow/login'), true);
  assert.equal(isAuthUrl('https://api.twitter.com/oauth/authorize'), true);
  assert.equal(isAuthUrl('https://x.com/elonmusk/status/123'), false);
  assert.equal(isAuthUrl('https://twitter.com/someone'), false);
});

test('isAuthUrl rejects plain http, lookalike hosts and garbage', () => {
  assert.equal(isAuthUrl('http://accounts.google.com/'), false);
  assert.equal(isAuthUrl('https://accounts.google.com.evil.com/'), false);
  assert.equal(isAuthUrl('https://evilaccounts.google.com.attacker.io/'), false);
  assert.equal(isAuthUrl('not a url'), false);
});

test('isSameHost compares hostnames only', () => {
  assert.equal(isSameHost('https://gemini.google.com/app/1', 'https://gemini.google.com/'), true);
  assert.equal(isSameHost('https://example.com/', 'https://gemini.google.com/'), false);
  assert.equal(isSameHost('nope', 'https://gemini.google.com/'), false);
});

test('isSafeExternalUrl only passes http and https', () => {
  assert.equal(isSafeExternalUrl('https://example.com/'), true);
  assert.equal(isSafeExternalUrl('http://example.com/'), true);
  assert.equal(isSafeExternalUrl('file:///C:/Windows/System32/calc.exe'), false);
  assert.equal(isSafeExternalUrl('ms-msdt:/id PCWDiagnostic'), false);
  assert.equal(isSafeExternalUrl('search-ms:query=x'), false);
  assert.equal(isSafeExternalUrl('garbage'), false);
});
