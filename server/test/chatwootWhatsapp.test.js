// The WhatsApp bridge must accept only real human replies from its own Chatwoot API inbox.
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/solarcare-test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
process.env.CHATWOOT_URL = 'https://chatwoot.test';
process.env.CHATWOOT_ACCOUNT_ID = '1';
process.env.CHATWOOT_WHATSAPP_INBOX_ID = '22';
process.env.CHATWOOT_WHATSAPP_INBOX_IDENTIFIER = 'api-inbox-token';
process.env.CHATWOOT_WHATSAPP_ACCESS_TOKEN = 'private-token';

import assert from 'node:assert/strict';
import test from 'node:test';

const { isHumanWhatsAppReply } = await import('../src/services/chatwootWhatsapp.js');

const humanReply = {
  event: 'message_created',
  id: 91,
  message_type: 'outgoing',
  private: false,
  content: 'I will check this for you.',
  sender: { type: 'user' },
  conversation: { id: 17, inbox_id: 22 },
};

test('accepts a human reply from the configured WhatsApp inbox', () => {
  assert.equal(isHumanWhatsAppReply(humanReply), true);
});

test('rejects another inbox, private notes and mirrored bot messages', () => {
  assert.equal(isHumanWhatsAppReply({ ...humanReply, conversation: { id: 17, inbox_id: 99 } }), false);
  assert.equal(isHumanWhatsAppReply({ ...humanReply, private: true }), false);
  assert.equal(isHumanWhatsAppReply({
    ...humanReply,
    content_attributes: { solarcare_origin: 'solarcare_whatsapp_bot' },
  }), false);
  assert.equal(isHumanWhatsAppReply({ ...humanReply, sender: { type: 'agent_bot' } }), false);
});
