import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = JSON.parse(fs.readFileSync(new URL('../../automation/n8n-workflows/send-whatsapp.json', import.meta.url), 'utf8'));
const source = workflow.nodes.find((node) => node.name === 'Prepare message').parameters.jsCode
  .replaceAll('$json', 'inputJson')
  .replaceAll('$env', 'environment');
const prepare = new Function('inputJson', 'environment', source);

const format = (event, text) => prepare({ event, text }, { WHATSAPP_DRY_RUN: 'true' }).json.text;

test('WhatsApp messages receive one relevant emoji without duplicating an existing one', () => {
  assert.equal(format('payment_verified', 'Your payment is verified.'), '✅ Your payment is verified.');
  assert.equal(format('visit_eta', 'Your technician is on the way.'), '🚐 Your technician is on the way.');
  assert.equal(format('bot_reply', 'Your warranty is active.'), '🛡️ Your warranty is active.');
  assert.equal(format('ticket_created', '⚠️ Safety ticket opened.'), '⚠️ Safety ticket opened.');
});
