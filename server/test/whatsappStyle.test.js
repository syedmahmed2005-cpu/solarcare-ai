// Style of every WhatsApp message (backend texts and n8n message nodes, in three languages):
// emoji + *bold title*, no links, link previews off.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TEXTS, say, withoutLinks, formatAnswer } from '../src/services/whatsappMessages.js';

const LANGS = ['en', 'roman', 'ur'];
const LINK = /https?:|www\.|\/(?:customer|admin|technician|estimate|register)\b|[a-z0-9]\.(?:tech|com|test|pk|app)\b/i;
const TITLE = /^\p{Extended_Pictographic}️? \*[^*\n]+\*\n/u;
const node = (file, name) => JSON.parse(fs.readFileSync(new URL(`../../automation/n8n-workflows/${file}.json`, import.meta.url), 'utf8'))
  .nodes.find((n) => n.name === name).parameters.jsCode;
const clean = (text, label) => {
  assert.ok(text && !LINK.test(text), `${label} has a link or is empty:\n${text}`);
  assert.doesNotMatch(text, /undefined|\[object|NaN|null/, `${label} has a missing value:\n${text}`);
};

// Arguments for the texts that need values.
const ARGS = {
  welcome: ['Fatima'], bookSystem: [['5.85 kW (SC-2026-0022)']], bookChoiceHint: [2], bookAddress: ['House 12'],
  bookDate: [['Thu 17 Dec', 'Fri 18 Dec', 'Sat 19 Dec']], bookDateHint: ['late', '15 Jan'], windowName: ['any'],
  bookSummary: [{ category: 'Low output', issue: 'low units', system: '5.85 kW', address: 'House 12', when: 'Thu 17 Dec, morning', inspection: 'note' }],
  bookSlots: ['Thu 17 Dec, morning', ['Fri 18 Dec, 9:00 am', 'Sat 19 Dec, 12:00 pm', 'Sat 19 Dec, 3:00 pm']],
  bookDone: ['TK-2026-0008', 'Thu 17 Dec, 9:00 am', 'Bilal'], bookExistingVisit: ['TK-2026-0008', 'Thu 17 Dec, 9:00 am', 'Bilal'],
  bookExisting: ['TK-2026-0008'], bookNoVisit: ['TK-2026-0008'], walletBlocked: [1912105], rateSaved: [5, 'Installation SC-2026-0022'],
  rateSorry: [2, 'Installation SC-2026-0022'], rateLimited: ['923001234567'], locationThanks: ['Bilal', 'TK-2026-0008'],
  locationForward: [{ reference: 'TK-2026-0008', customer: 'Fatima', phone: '923001234567', coordinates: '31.46, 74.27', place: 'Home', address: 'House 12' }],
  visitConfirmed: ['TK-2026-0008', 'Thu 17 Dec, 9:00 am', 'Bilal'], visitChange: ['TK-2026-0008'], otherVisits: ['TK-2026-0009', 2],
  ticketCreated: ['TK-2026-0008', 'SC-2026-0022'], ticketExisting: ['TK-2026-0008'], visitBooked: ['Thu 17 Dec, 9:00 am', 'Bilal'],
  nextSteps: [true], noOrderForTicket: ['923001234567'], guestSupport: ['923001234567'], assistantAnswer: ['Your warranty is active.'],
  cancelled: ['your booking'], restarted: ['your booking'], expired: ['your booking'], welcomeBack: ['your booking'], resume: ['your booking'],
};
// Short lines used inside another message: no title of their own.
const PARTS = ['menuHint', 'restarted', 'welcomeBack', 'resume', 'windowName', 'bookEarliest', 'bookOtherSystem', 'bookInspection', 'bookSlotTaken',
  'bookAnswerVisit', 'bookTrack', 'rateReviewAsk', 'rateReviewAskLow', 'otherVisits', 'ticketCreated', 'ticketExisting', 'visitBooked', 'nextSteps', 'guestInvite', 'flowBooking', 'flowRating'];

test('every backend text exists in three languages, has no link, and full messages start with emoji + bold title', () => {
  for (const key of Object.keys(TEXTS)) {
    for (const lang of LANGS) {
      assert.ok(TEXTS[key][lang], `${key} is missing in ${lang}`);
      const text = say(lang, key, ...(ARGS[key] || []));
      clean(text, `${key} (${lang})`);
      if (!PARTS.includes(key)) assert.match(text, TITLE, `${key} (${lang}) has no title`);
      if (lang === 'ur' && key !== 'bookInspection') assert.match(text, /[؀-ۿ]/, `${key} is not in Urdu`);
    }
  }
});

test('links are removed from any text; our own site is named instead', () => {
  assert.equal(withoutLinks('Open https://solarcares.tech/estimate.'), 'Open the SolarCare website.');
  assert.equal(withoutLinks('Visit www.example.com/a?b=1 or call us'), 'Visit or call us');
  assert.equal(withoutLinks('Go to solarcares.tech today'), 'Go to the SolarCare website today');
  assert.equal(withoutLinks('Open [My Orders](/customer/orders) now'), 'Open My Orders now');
  for (const keep of ['Write to info@solarcares.tech please', 'A 5.85 kW system costs Rs 1,200,000.', 'Order SC-2026-0022, 9.30 am']) assert.equal(withoutLinks(keep), keep);
  assert.equal(formatAnswer('🤖 *SolarCare Assistant*\n\n## Steps\n- **Clean** the panels\n- Check the app'), '*Steps*\n• *Clean* the panels\n• Check the app');
});

test('"Send WhatsApp" strips links, adds a missing title, and turns link previews off', () => {
  const prepare = new Function('$json', '$env', node('send-whatsapp', 'Prepare message'));
  const format = (text) => prepare({ event: 'bot_reply', text }, { WHATSAPP_DRY_RUN: 'true' }).json.text;
  assert.equal(format('Your payment is verified.'), '☀️ *SolarCare*\n\nYour payment is verified.');
  assert.equal(format('✅ *Payment Verified*\n\nOrder: SC-2026-0022'), '✅ *Payment Verified*\n\nOrder: SC-2026-0022');
  assert.equal(format('✅ *Done*\n\nSee https://solarcares.tech/x.'), '✅ *Done*\n\nSee the SolarCare website.');
  assert.equal(format(''), '');
  for (const text of ['🔧 a https://maps.google.com/?q=1,2 b', '🔧 info@solarcares.tech 5.85 kW']) assert.equal(format(text), withoutLinks(text));

  const data = { 'Prepare message': { mediaKind: 'none', text: 'Hi' }, 'Can send?': { chatId: '923001234567@c.us' } };
  const { json } = new Function('$', '$env', node('send-whatsapp', 'Build WAHA request'))((name) => ({ item: { json: data[name] } }), {});
  assert.deepEqual(json, { endpoint: 'sendText', body: { session: 'default', chatId: '923001234567@c.us', text: 'Hi', linkPreview: false } });
});

const url = 'https://solarcares.tech/x';
const person = (language, role) => ({ role, name: 'Fatima Noor', phone: '923001234567', language });
const customer = { name: 'Fatima Noor', phone: '923001234567' };
const technician = { name: 'Bilal Ahmed', phone: '923007654321' };

// Runs an n8n Code node; `nodes` are the outputs of earlier nodes, `items` its input.
const run = (file, name, items, nodes = {}) => new Function('$input', '$', node(file, name))(
  { first: () => ({ json: items[0] }), all: () => items.map((json) => ({ json })) },
  (n) => ({ first: () => ({ json: nodes[n] }) }),
);
// Checks the messages of all languages: right style, and really three different languages.
const checkAll = (label, build, count) => {
  const texts = LANGS.map((lang) => {
    const out = build(lang);
    assert.equal(out.length, count, `${label} sends ${count} message(s)`);
    out.forEach(({ json }) => {
      assert.ok(json.to && json.event && json.sourceWorkflow);
      clean(json.text, `${label} (${lang})`);
      assert.match(json.text, TITLE, `${label} (${lang}) has no title`);
    });
    return out[0].json.text;
  });
  assert.equal(new Set(texts).size, 3, `${label} is translated`);
  assert.match(texts[2], /[؀-ۿ]/);
  assert.equal(build('other')[0].json.text, texts[0], `${label} falls back to English`);
};

test('every instant WhatsApp event is linkless, titled and translated', () => {
  const data = {
    orderId: 'SC-2026-0022', ticketId: 'TK-2026-0008', system: '5.85 kW', totalAmount: 900000, advanceAmount: 270000, advancePercent: 30, amount: 270000,
    receiptNo: 'RC-2026-0001', reason: 'unclear photo', whenText: 'Thu 17 Dec, 9:00 am', durationHours: 3, address: 'House 12, Johar Town', mapUrl: url, jobLink: url,
    orderLink: url, ticketLink: url, paymentLink: url, receiptLink: url, warrantyLink: url, adminTicketLink: url, adminReviewsLink: url, technician, customer,
    warrantyUntil: '1 Dec 2036', category: 'Low output', safetyRelated: true, channel: 'whatsapp', resolution: 'Cleaned panels', stars: 1, text: 'late', ratedOn: 'WhatsApp', job: 'Service visit',
    supportAlert: { customer, orderId: 'SC-2026-0022', installedSystem: '5.85 kW', warrantyStatus: 'active', serviceHistory: 'none', stepsTried: [], escalationReason: 'Asked for a person', adminTicketLink: url },
  };
  const events = {
    order_placed: ['customer'], payment_verified: ['customer'], payment_rejected: ['customer'], installation_scheduled: ['customer', 'technician'],
    installation_completed: ['customer'], ticket_created: ['customer', 'support'], bot_escalation: ['support'], visit_scheduled: ['customer', 'technician'],
    visit_moved: ['customer', 'technician'], visit_auto_booked: ['admin'], ticket_resolved: ['customer'], low_rating: ['admin'],
  };
  for (const [event, roles] of Object.entries(events)) {
    checkAll(event, (lang) => run('events-instant-whatsapp', `Message: ${event}`, [{ body: { event, data: { ...data, recipients: roles.map((r) => person(lang, r)) } } }]), roles.length);
  }
});

test('every scheduled WhatsApp message is linkless, titled and translated', () => {
  const job = { send: ['customer_whatsapp'], appointmentId: 'a1', reference: 'TK-2026-0008', time: '09:00', address: 'House 12', mapUrl: url, jobLink: url, details: 'Low output', type: 'Service visit', technician };
  checkAll('rating request', (language) => run('rating-requests', 'WhatsApp message',
    [{ ...job, jobType: 'service', job: 'Service visit TK-2026-0008', technician: 'Bilal Ahmed', reviewUrl: url, customer: { ...customer, language } }]), 1);
  for (const reason of ['on_the_way', 'soon']) {
    checkAll(`visit ETA ${reason}`, (language) => run('visit-eta-location-request', 'ETA message', [{ ...job, reason, customer: { ...customer, language } }]), 1);
  }
  checkAll('morning schedule', (language) => run('technician-morning-schedule', 'One message per technician',
    [{ dateText: 'Thu 17 Dec 2026', technicians: [{ ...technician, language, jobs: [{ ...job, customer }] }] }]), 1);
  checkAll('overdue alert', (language) => run('overdue-alerts', 'Alert message', [{ ids: ['v1'] }], {
    'Mark tickets alerted': { ids: ['t1'] },
    'Overdue tickets': { admin: { phone: '923001234567', language }, tickets: [{ id: 't1', ticketId: 'TK-2026-0008', category: 'Low output', hoursOpen: 52, customer, safetyRelated: true, adminLink: url }] },
    'Overdue visits': { visits: [{ appointmentId: 'v1', type: 'Service visit', reference: 'TK-2026-0009', hoursOverdue: 2, overdueReason: 'not started', customer, technician, adminLink: url }] },
  }), 1);
  checkAll('daily summary', (language) => run('admin-daily-summary', 'Summary message', [{ alreadySent: false }], {
    'Daily summary': { admin: { phone: '923001234567', language }, summary: {
      dateText: 'Wed 16 Dec 2026', date: '2026-12-16', orders: { count: 2, value: 1800000 }, revenue: { amount: 270000, paymentsVerified: 1 }, payments: { pending: 3, needReview: 1 },
      jobs: { installationsCompleted: 1, visitsDone: 2 }, tickets: { new: 1, open: 4, safetyOpen: [{ ticketId: 'TK-2026-0008', category: 'Wiring', status: 'in_review' }] },
      overdue: { tickets: 1, visits: 0 }, lowStockItems: 2, rating: { count: 1, average: 5 }, dashboardLink: url } },
  }), 1);
  checkAll('low stock', (language) => run('low-stock-alerts', 'Alert message', [{ ids: ['1'] }], {
    'Low-stock items': { totalLow: 2, admin: { phone: '923001234567', language }, due: [{ id: '1', name: 'Panel', sku: 'PNL-1', available: 2, unit: 'pcs', lowStockThreshold: 5, reorderQuantity: 20, link: url, supplier: { id: 's1', name: 'Solar Supply', phone: '923002222222', language } }] },
  }), 2);
});
