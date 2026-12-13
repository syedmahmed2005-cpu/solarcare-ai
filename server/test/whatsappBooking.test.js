// Tests for the WhatsApp service flow helpers: reading a visit date from the customer's words,
// guessing the complaint category, picking free visit slots from technician calendars, and
// reading a rating of 1 to 5 from a reply.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret';
process.env.MONGODB_URI ||= 'mongodb://localhost:27017/solarcare-test';

const { parseVisitDate, guessCategory, parseStars } = await import('../src/services/whatsappServiceFlows.js');
const { pickFreeSlots, VISIT_WINDOWS } = await import('../src/services/scheduling.js');

const TODAY = '2026-12-08'; // a Tuesday

test('visit dates: words, weekdays and typed dates', () => {
  assert.deepEqual(parseVisitDate('tomorrow', TODAY), { ymd: '2026-12-09' });
  assert.deepEqual(parseVisitDate('Kal', TODAY), { ymd: '2026-12-09' });
  assert.deepEqual(parseVisitDate('parson', TODAY), { ymd: '2026-12-10' });
  assert.deepEqual(parseVisitDate('friday', TODAY), { ymd: '2026-12-11' });
  assert.deepEqual(parseVisitDate('next tuesday', TODAY), { ymd: '2026-12-15' });
  assert.deepEqual(parseVisitDate('15 Dec', TODAY), { ymd: '2026-12-15' });
  assert.deepEqual(parseVisitDate('Dec 15th', TODAY), { ymd: '2026-12-15' });
  assert.deepEqual(parseVisitDate('15/12', TODAY), { ymd: '2026-12-15' });
  assert.deepEqual(parseVisitDate('2026-12-20', TODAY), { ymd: '2026-12-20' });
  assert.deepEqual(parseVisitDate('3 Jan', TODAY), { ymd: '2027-01-03' }); // next year, still within 30 days
});

test('visit dates: today, too far, impossible and unreadable dates are refused', () => {
  assert.deepEqual(parseVisitDate('today', TODAY), { error: 'early' });
  assert.deepEqual(parseVisitDate('8/12', TODAY), { error: 'early' });
  assert.deepEqual(parseVisitDate('2026-12-01', TODAY), { error: 'early' });
  assert.deepEqual(parseVisitDate('20 Jan', TODAY), { error: 'late' });
  assert.deepEqual(parseVisitDate('31/02', TODAY), { error: 'unknown' });
  assert.deepEqual(parseVisitDate('whenever you can', TODAY), { error: 'unknown' });
});

test('category guessed from a description', () => {
  assert.equal(guessCategory('sparks are coming from the wire near the inverter'), 'wiring');
  assert.equal(guessCategory('inverter is showing a red light'), 'inverter_error');
  assert.equal(guessCategory('one panel is cracked after the storm'), 'panel_damage');
  assert.equal(guessCategory('units kam ban rahe hain pichle hafte se'), 'low_output');
  assert.equal(guessCategory('system band hai subah se'), 'no_power');
  assert.equal(guessCategory('please clean my panels'), 'other');
});

// A technician calendar as loadTechnicianCalendars builds it.
function calendar(name, { skills = ['maintenance'], areas = ['Johar Town'], jobs = [], availability = {} } = {}) {
  const byDay = {};
  for (const job of jobs) (byDay[job.ymd] ||= []).push({ scheduledAt: new Date(`${job.ymd}T${job.time}:00+05:00`), durationHours: job.hours || 3 });
  return { tech: { _id: name, name, phone: '923001234567' }, profile: { skills, serviceAreas: areas, availability }, jobs: Object.values(byDay).flat(), byDay };
}
const pkTime = (date) => date.toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
const options = { fromYmd: '2026-12-09', skills: { required: ['maintenance'] }, address: { area: 'Johar Town' } };

test('free slots: a free day offers its morning, afternoon and evening start', () => {
  const slots = pickFreeSlots([calendar('Ali')], options);
  assert.deepEqual(slots.map((s) => pkTime(s.start)), ['Wed 09:00', 'Wed 12:00', 'Wed 15:00']);
  assert.equal(slots[0].technician.name, 'Ali');
});

test('free slots: a booked morning is not offered, and a window limits the search', () => {
  const busy = calendar('Ali', { jobs: [{ ymd: '2026-12-09', time: '09:00' }] });
  assert.deepEqual(pickFreeSlots([busy], options).map((s) => pkTime(s.start)), ['Wed 12:00', 'Wed 15:00', 'Thu 09:00']);
  assert.deepEqual(pickFreeSlots([busy], { ...options, days: 1, window: VISIT_WINDOWS.morning, limit: 1 }), []);
  assert.equal(pkTime(pickFreeSlots([busy], { ...options, days: 1, window: VISIT_WINDOWS.afternoon, limit: 1 })[0].start), 'Wed 12:00');
});

test('free slots: skills, service area, days off and the daily limit are respected', () => {
  const wrongSkill = calendar('Bilal', { skills: ['installation'] });
  const otherArea = calendar('Usman', { areas: ['DHA'] });
  const local = calendar('Ali');
  // The technician with the required skill is used; for the same time the one covering the area wins.
  assert.equal(pickFreeSlots([wrongSkill, otherArea], options)[0].technician.name, 'Usman');
  assert.equal(pickFreeSlots([otherArea, local], options)[0].technician.name, 'Ali');
  // Nobody has the skill: anyone free is offered (the same rule as the automatic booking).
  assert.equal(pickFreeSlots([wrongSkill], options)[0].technician.name, 'Bilal');
  // Sunday (13 Dec 2026) is not a working day by default.
  assert.equal(pkTime(pickFreeSlots([local], { ...options, fromYmd: '2026-12-13', limit: 1 })[0].start), 'Mon 09:00');
  // One job a day at most: a day with a job has no free slot.
  const oneJobADay = calendar('Ali', { availability: { maxJobsPerDay: 1 }, jobs: [{ ymd: '2026-12-09', time: '15:00' }] });
  assert.equal(pkTime(pickFreeSlots([oneJobADay], { ...options, limit: 1 })[0].start), 'Thu 09:00');
});

test('customer scheduling stays on the requested date and requires a qualified technician', () => {
  const wrongSkill = calendar('Bilal', { skills: ['installation'] });
  assert.deepEqual(pickFreeSlots([wrongSkill], { ...options, days: 1, strictSkills: true }), []);

  const fullyBooked = calendar('Ali', {
    availability: { maxJobsPerDay: 1 },
    jobs: [{ ymd: '2026-12-09', time: '09:00' }],
  });
  assert.deepEqual(pickFreeSlots([fullyBooked], { ...options, days: 1, strictSkills: true }), []);
  assert.equal(pkTime(pickFreeSlots([fullyBooked], { ...options, days: 2, strictSkills: true, limit: 1 })[0].start), 'Thu 09:00');
});

test('ratings: a reply of 1 to 5 in digits, words or stars', () => {
  assert.equal(parseStars('5'), 5);
  assert.equal(parseStars(' 4. '), 4);
  assert.equal(parseStars('3 stars'), 3);
  assert.equal(parseStars('2/5'), 2);
  assert.equal(parseStars('⭐⭐⭐⭐'), 4);
  assert.equal(parseStars('0'), 0); // a number outside 1 to 5 gets the hint
  assert.equal(parseStars('6'), 0);
  assert.equal(parseStars('10'), 0);
  assert.equal(parseStars('5 panels are dirty'), null); // a sentence is not a rating
  assert.equal(parseStars('confirm'), null);
});
