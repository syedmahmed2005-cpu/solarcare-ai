// Tests for the WhatsApp flow engine (services/whatsappFlows.js): commands, choices, language,
// expiry and the routing of one message, with a small fake flow and a plain object as the session.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defineFlow, detectCommand, parseChoice, parseMenuChoice, pickLanguage, isFlowExpired, routeFlow,
} from '../src/services/whatsappFlows.js';

// A conversation object with the two model functions the engine calls.
function fakeSession(flow) {
  return {
    flow,
    markModified() {},
    set(path, value) { this[path] = value; },
  };
}

// The context routeFlow gets for one text message.
const context = (session, text, extra = {}) => ({ session, user: null, phone: '923451112233', lang: 'en', text, image: null, now: new Date(), link: (p) => `https://site.test${p}`, isNewChat: false, ...extra });

defineFlow('rating', {
  steps: [
    { key: 'stars', expects: 'rating', ask: () => 'Stars?', read: (ctx, input) => (parseChoice(input, 5) ? { value: parseChoice(input, 5) } : { error: 'Reply 1 to 5.' }) },
    { key: 'review', expects: 'review', acceptsAnyText: true, ask: () => 'Review?', read: (ctx, input) => ({ value: input, end: [`Saved ${ctx.answers.stars}`] }) },
  ],
});

test('detects global commands only as whole messages', () => {
  assert.equal(detectCommand('Menu'), 'menu');
  assert.equal(detectCommand(' back. '), 'back');
  assert.equal(detectCommand('cancel karo'), 'cancel');
  assert.equal(detectCommand('Assalam o alaikum'), 'greeting');
  assert.equal(detectCommand('agent'), 'agent');
  assert.equal(detectCommand('please cancel my order SC-2026-0001'), null);
  assert.equal(detectCommand('stop'), null); // STOP is the opt-out, handled before the flows
});

test('reads numbered and worded menu choices', () => {
  assert.equal(parseChoice('2.', 3), 2);
  assert.equal(parseChoice('option 3', 3), 3);
  assert.equal(parseChoice('4', 3), null);
  assert.equal(parseChoice('2 ACs', 3), null);
  assert.equal(parseMenuChoice('1'), 'order');
  assert.equal(parseMenuChoice('book technician'), 'booking');
  assert.equal(parseMenuChoice('I need help'), 'assistant');
  assert.equal(parseMenuChoice('my inverter shows an error since yesterday evening'), null);
});

test('keeps the chat language when an answer is only a number', () => {
  assert.equal(pickLanguage('mujhe solar lagwana hai', 'en'), 'roman');
  assert.equal(pickLanguage('350', 'roman'), 'roman');
  assert.equal(pickLanguage('I want a quote', 'roman'), 'en');
  assert.equal(pickLanguage('بجلی نہیں آ رہی', 'en'), 'ur');
});

test('a flow expires after 24 hours', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  assert.equal(isFlowExpired({ name: 'order', updatedAt: new Date('2026-12-08T13:00:00Z') }, now), false);
  assert.equal(isFlowExpired({ name: 'order', updatedAt: new Date('2026-12-08T11:00:00Z') }, now), true);
  assert.equal(isFlowExpired(undefined, now), false);
});

test('a greeting shows the menu and a choice opens the assistant', async () => {
  const session = fakeSession();
  const menu = await routeFlow(context(session, 'hi'));
  assert.equal(menu.handled, 'menu');
  assert.equal(session.flow.name, 'menu');
  const chosen = await routeFlow(context(session, '3'));
  assert.equal(chosen.handled, 'assistant_mode');
  assert.equal(session.flow.name, 'assistant');
  assert.deepEqual(await routeFlow(context(session, 'How long is the panel warranty?')), { pass: true });
});

test('a question at the menu goes to the assistant and a newer visit prompt keeps its digit', async () => {
  const session = fakeSession({ name: 'menu', step: 'choose', updatedAt: new Date(Date.now() - 60000) });
  assert.equal(await routeFlow(context(session, 'what is net metering?')), null);
  assert.equal(await routeFlow(context(session, '1', { otherPromptAt: new Date() })), null);
  assert.equal(session.flow.name, 'menu');
});

test('a step flow validates, goes back, answers a safety report and finishes', async () => {
  const session = fakeSession({ name: 'rating', step: 'stars', expects: 'rating', answers: {}, updatedAt: new Date() });
  const invalid = await routeFlow(context(session, '9'));
  assert.deepEqual([invalid.handled, invalid.texts], ['flow_invalid', ['Reply 1 to 5.']]);
  const next = await routeFlow(context(session, '4'));
  assert.deepEqual([next.handled, session.flow.step, session.flow.answers.stars], ['flow_step', 'review', 4]);
  const back = await routeFlow(context(session, 'back'));
  assert.deepEqual([back.handled, session.flow.step], ['flow_back', 'stars']);
  const safety = await routeFlow(context(session, 'there are sparks from the inverter'));
  assert.equal(safety.pass, true);
  assert.match(safety.resumeText, /Stars\?/);
  await routeFlow(context(session, '5'));
  const done = await routeFlow(context(session, 'Very good work'));
  assert.deepEqual([done.handled, done.texts, session.flow], ['rating_done', ['Saved 5'], undefined]);
});

test('cancel leaves a step flow and an expired flow is closed with a note', async () => {
  const session = fakeSession({ name: 'rating', step: 'stars', expects: 'rating', answers: {}, updatedAt: new Date() });
  const cancelled = await routeFlow(context(session, 'cancel'));
  assert.equal(cancelled.handled, 'flow_cancelled');
  assert.equal(session.flow.name, 'menu');

  const old = fakeSession({ name: 'rating', step: 'stars', answers: {}, updatedAt: new Date(Date.now() - 25 * 3600000) });
  const expired = await routeFlow(context(old, 'ok'));
  assert.equal(expired.handled, 'flow_expired');
  assert.match(expired.texts[0], /24 hours/);
});

defineFlow('booking', {
  cancelText: () => 'Saved so far.',
  steps: [{ key: 'note', expects: 'text', acceptsAnyText: true, ask: () => 'Note?', read: () => ({ end: ['Done'] }) }],
});

test('a flow that saves as it goes cancels with its own text and expires without a note', async () => {
  const session = fakeSession({ name: 'booking', step: 'note', answers: {}, updatedAt: new Date() });
  const cancelled = await routeFlow(context(session, 'cancel'));
  assert.equal(cancelled.texts[0], 'Saved so far.');

  const old = fakeSession({ name: 'booking', step: 'note', answers: {}, updatedAt: new Date(Date.now() - 25 * 3600000) });
  assert.equal(await routeFlow(context(old, 'my panels look dusty this week')), null);
  assert.equal(old.flow, undefined);
});

test('a new chat that answers a visit or rating request does not get the menu', async () => {
  const greeting = await routeFlow(context(fakeSession(undefined), '5', { isNewChat: true }));
  assert.equal(greeting.handled, 'menu');
  assert.equal(await routeFlow(context(fakeSession(undefined), '5', { isNewChat: true, otherPromptAt: new Date() })), null);
});
