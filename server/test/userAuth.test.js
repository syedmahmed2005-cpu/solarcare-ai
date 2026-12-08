// Auth model tests: password and Google-only customer accounts must fail closed
// and private authentication identifiers must never appear in API JSON.
import assert from 'node:assert/strict';
import test from 'node:test';
import User from '../src/models/User.js';

test('a Google-only customer cannot authenticate with an arbitrary password', async () => {
  const user = new User({
    name: 'Google Customer',
    email: 'google.customer@example.com',
    googleId: 'google-subject-123',
    role: 'customer',
  });

  assert.equal(await user.comparePassword('anything'), false);
});

test('Google subject identifiers are excluded from user JSON', () => {
  const user = new User({
    name: 'Google Customer',
    email: 'google.customer@example.com',
    googleId: 'google-subject-123',
    role: 'customer',
  });

  assert.equal('googleId' in user.toJSON(), false);
});
