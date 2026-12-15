// Tests for the WhatsApp sending rules (can-send), the wallet rule (an overdue payment refuses a
// normal ticket, never a safety report or a handoff) and the @lid step of the n8n inbound workflow.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Order from '../src/models/Order.js';
import { sendBlockReason } from '../src/controllers/whatsapp.controller.js';
import { walletSummary } from '../src/services/wallet.js';
import { checkWalletRule, SAFETY_KEYWORDS } from '../src/services/tickets.js';
import { say } from '../src/services/whatsappMessages.js';

const REAL = '923211234567';
const DEMO = '923451140001';

test('an empty allowlist means no restriction in live mode', () => {
  assert.equal(sendBlockReason({ to: REAL, mode: 'live' }), null);
  assert.equal(sendBlockReason({ to: REAL, mode: 'live', allowlist: ['03211234567'] }), null);
  assert.equal(sendBlockReason({ to: REAL, mode: 'live', allowlist: ['923000000001'] }), 'not_on_allowlist');
});

test('made-up demo numbers never get a live message but work in dry-run', () => {
  assert.equal(sendBlockReason({ to: DEMO, mode: 'live' }), 'demo_number');
  assert.equal(sendBlockReason({ to: DEMO, mode: 'live', allowlist: [DEMO] }), 'demo_number');
  assert.equal(sendBlockReason({ to: DEMO, mode: 'live', event: 'whatsapp_opt_out', optedOut: true }), 'demo_number');
  assert.equal(sendBlockReason({ to: DEMO, mode: 'unknown' }), 'demo_number');
  assert.equal(sendBlockReason({ to: DEMO, mode: 'dry-run' }), null);
  assert.equal(sendBlockReason({ to: '923451141001', mode: 'live' }), null);
});

test('the other sending rules still apply', () => {
  assert.equal(sendBlockReason({ to: '12345', mode: 'live' }), 'invalid_number');
  assert.equal(sendBlockReason({ to: '923000000001', mode: 'dry-run' }), 'placeholder_number');
  assert.equal(sendBlockReason({ to: REAL, mode: 'live', optedOut: true }), 'opted_out');
  assert.equal(sendBlockReason({ to: REAL, mode: 'live', optedOut: true, event: 'whatsapp_opt_out' }), null);
  assert.equal(sendBlockReason({ to: REAL, mode: 'live', sentToday: 50, dailyCap: 50 }), 'daily_cap_reached');
});

test('wallet rule: safety reports pass with an overdue payment, a paid customer is never blocked', async (t) => {
  const owes = (totalAmount) => t.mock.method(Order, 'find', () => ({ lean: async () => [{ status: 'completed', totalAmount, advanceAmount: 0, payment: {}, paymentDueDate: new Date(Date.now() - 3 * 86400000) }] }));
  owes(5000);
  assert.deepEqual(await checkWalletRule({ customerId: 'x', category: 'other', description: 'There are sparks near the inverter' }), { blockedBalance: 0, safetyRelated: true });
  assert.deepEqual(await checkWalletRule({ customerId: 'x', category: 'wiring', description: 'loose cable' }), { blockedBalance: 0, safetyRelated: true });
  owes(0);
  assert.deepEqual(await checkWalletRule({ customerId: 'x', category: 'other', description: 'cleaning' }), { blockedBalance: 0, safetyRelated: false });
});

test('wallet rule: a balance that is not due yet blocks nothing', async (t) => {
  for (const paymentDueDate of [undefined, new Date(Date.now() + 5 * 86400000)]) {
    t.mock.method(Order, 'find', () => ({ lean: async () => [{ status: 'completed', totalAmount: 5000, advanceAmount: 1000, payment: {}, paymentDueDate }] }));
    assert.deepEqual(await checkWalletRule({ customerId: 'x', category: 'other', description: 'cleaning' }), { blockedBalance: 0, safetyRelated: false });
  }
});

test('wallet rule: an overdue payment blocks a normal ticket (Gemini mocked)', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Gemini is mocked'); });
  t.mock.method(Order, 'find', () => ({ lean: async () => [{ status: 'completed', totalAmount: 5000, advanceAmount: 1000, payment: { receivedAmount: 1500 }, paymentDueDate: new Date(Date.now() - 3 * 86400000) }] }));
  assert.deepEqual(await checkWalletRule({ customerId: 'x', category: 'other', description: 'cleaning' }), { blockedBalance: 3500, safetyRelated: false });
});

test('a payment is overdue only after the end of its due day, and only its own order counts', () => {
  const due = { status: 'completed', totalAmount: 5000, advanceAmount: 0, payment: {}, paymentDueDate: new Date('2026-12-20T12:00:00+05:00') };
  const later = { ...due, totalAmount: 9000, paymentDueDate: undefined };
  assert.equal(walletSummary([due, later], new Date('2026-12-20T23:59:00+05:00')).overdueAmount, 0);
  assert.equal(walletSummary([due, later], new Date('2026-12-21T00:00:00+05:00')).overdueAmount, 5000);
  assert.equal(walletSummary([{ ...due, payment: { receivedAmount: 5000 } }], new Date('2027-01-01')).overdueAmount, 0);
  assert.equal(walletSummary([{ ...due, status: 'cancelled' }], new Date('2027-01-01')).overdueAmount, 0);
});

test('the overdue payment is explained in the language of the chat', () => {
  for (const [lang, word] of [['en', 'due date'], ['roman', 'due date guzar'], ['ur', 'آخری تاریخ گزر']]) {
    const text = say(lang, 'walletBlocked', 1912105, 'https://site.test/customer/wallet');
    assert.ok(text.includes(word) && text.includes('1,912,105') && text.includes('agent') && text.includes('/customer/wallet'));
  }
});

test('n8n inbound keeps @c.us and @lid people, drops the rest, and uses the number from WAHA', () => {
  const wf = JSON.parse(fs.readFileSync(new URL('../../automation/n8n-workflows/whatsapp-inbound.json', import.meta.url), 'utf8'));
  const code = (name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;
  const filter = (payload, store = {}) => new Function('$input', '$getWorkflowStaticData', code('Filter and prepare'))(
    { first: () => ({ json: { body: { event: 'message', payload } } }) }, () => store);
  const message = (from, extra = {}) => ({ id: `false_${from}_A1`, from, body: 'Hi', ...extra });
  assert.equal(filter(message('923211234567@c.us')).length, 1);
  const [lid] = filter(message('150000000008301@lid'));
  assert.equal(lid.json.from, '150000000008301@lid');
  for (const from of ['120363000000@g.us', 'status@broadcast', '123@newsletter']) assert.equal(filter(message(from)).length, 0);
  assert.equal(filter(message('150000000008301@lid', { fromMe: true })).length, 0);

  const resolve = (pn) => new Function('$input', '$', code('Use the phone number'))({ first: () => ({ json: { pn } }) }, () => ({ first: () => lid }));
  assert.equal(resolve('923211234567@c.us')[0].json.from, '923211234567@c.us');
  assert.equal(resolve('923211234567@c.us')[0].json.text, 'Hi');
  assert.throws(() => resolve(null), /no phone number/);
});

test('danger words are recognised in all three languages without Gemini', () => {
  for (const text of ['sparks from the inverter', 'inverter se chingari nikal rahi hai', 'dhuwan aa raha hai', 'panel ko haath lagane se current lagta hai', 'jalne ki boo aa rahi hai', 'انورٹر سے دھواں نکل رہا ہے', 'تار سے چنگاری نکل رہی ہے', 'آگ لگ گئی', 'کرنٹ لگتا ہے']) assert.ok(SAFETY_KEYWORDS.test(text), text);
  for (const text of ['panels par mitti hai, safai chahiye', 'units kam ban rahe hain', 'current month ka bill', 'آگے کیا کرنا ہے', 'پینل کی صفائی چاہیے', 'What is the current price?']) assert.ok(!SAFETY_KEYWORDS.test(text), text);
});
