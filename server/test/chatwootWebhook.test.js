import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { verifyChatwootWebhook } from '../src/utils/chatwootWebhook.js';

const secret = 'test-webhook-secret';
const body = Buffer.from('{"event":"message_created","id":42}');
const timestamp = 1_800_000_000;
const signature = `sha256=${crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), body])).digest('hex')}`;

test('accepts a current valid Chatwoot signature', () => {
  const result = verifyChatwootWebhook({
    rawBody: body,
    headers: { 'x-chatwoot-timestamp': String(timestamp), 'x-chatwoot-signature': signature },
    secret,
    now: timestamp * 1000,
  });
  assert.deepEqual(result, { ok: true, method: 'signature' });
});

test('rejects a changed body and an expired signature', () => {
  assert.equal(verifyChatwootWebhook({
    rawBody: Buffer.from('{}'),
    headers: { 'x-chatwoot-timestamp': String(timestamp), 'x-chatwoot-signature': signature },
    secret,
    now: timestamp * 1000,
  }).reason, 'invalid_signature');

  assert.equal(verifyChatwootWebhook({
    rawBody: body,
    headers: { 'x-chatwoot-timestamp': String(timestamp), 'x-chatwoot-signature': signature },
    secret,
    toleranceSeconds: 300,
    now: (timestamp + 301) * 1000,
  }).reason, 'expired_signature');
});

test('supports a constant-time shared-secret header for connectivity tests', () => {
  assert.deepEqual(verifyChatwootWebhook({
    headers: { 'x-chatwoot-webhook-secret': secret },
    secret,
  }), { ok: true, method: 'header_secret' });
  assert.equal(verifyChatwootWebhook({ headers: {}, secret }).ok, false);
});

test('accepts a signature from any of several configured secrets', () => {
  const result = verifyChatwootWebhook({
    rawBody: body,
    headers: { 'x-chatwoot-timestamp': String(timestamp), 'x-chatwoot-signature': signature },
    secret: ['agent-bot-secret', secret],
    now: timestamp * 1000,
  });
  assert.deepEqual(result, { ok: true, method: 'signature' });
  assert.equal(verifyChatwootWebhook({
    rawBody: body,
    headers: { 'x-chatwoot-timestamp': String(timestamp), 'x-chatwoot-signature': signature },
    secret: ['agent-bot-secret', 'other-secret'],
    now: timestamp * 1000,
  }).reason, 'invalid_signature');
});
