// Profile preference updates keep the existing WhatsApp delivery rules user-controlled.
import assert from 'node:assert/strict';
import test from 'node:test';
import { updateProfile } from '../src/controllers/auth.controller.js';

function request(body, initialOptOut = false) {
  const user = {
    name: 'Old Name',
    phone: '03000000000',
    address: { line1: 'Old address', area: 'Old area', city: 'Lahore' },
    whatsappOptOut: initialOptOut,
    async save() { this.saved = true; },
  };
  return { req: { body, user }, user };
}

const response = () => ({
  json(payload) { this.payload = payload; return payload; },
});

test('profile updates can turn WhatsApp reminders off', async () => {
  const body = {
    name: 'Updated Name',
    phone: '03001234567',
    address: { line1: '12 Solar Street', area: 'Johar Town', city: 'Lahore' },
    whatsappOptOut: true,
  };
  const { req, user } = request(body);
  const res = response();

  await updateProfile(req, res);

  assert.equal(user.whatsappOptOut, true);
  assert.equal(user.saved, true);
  assert.equal(res.payload.user, user);
});

test('older profile clients preserve the current WhatsApp preference', async () => {
  const body = {
    name: 'Updated Name',
    phone: '03001234567',
    address: { line1: '12 Solar Street', area: 'Johar Town', city: 'Lahore' },
  };
  const { req, user } = request(body, true);

  await updateProfile(req, response());

  assert.equal(user.whatsappOptOut, true);
});
