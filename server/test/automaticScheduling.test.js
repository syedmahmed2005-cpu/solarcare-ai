import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAutomaticInstallationSuggestion } from '../src/services/scheduling.js';

const suggestion = ({ name, slot, eligible = true, areaMatch = true, score = 50 }) => ({
  technician: { _id: name.toLowerCase(), name },
  earliestSlot: new Date(`${slot}+05:00`),
  eligible,
  areaMatch,
  score,
});

test('automatic installation scheduling prioritises the customer preferred date', () => {
  const laterLocalTechnician = suggestion({ name: 'Ali', slot: '2026-12-21T09:00:00', score: 100 });
  const preferredDateTechnician = suggestion({ name: 'Usman', slot: '2026-12-20T09:00:00', areaMatch: false, score: 40 });

  const selected = selectAutomaticInstallationSuggestion(
    [laterLocalTechnician, preferredDateTechnician],
    new Date('2026-12-20T12:00:00+05:00'),
  );

  assert.equal(selected.technician.name, 'Usman');
});

test('automatic installation scheduling uses service area and score to break date ties', () => {
  const outsideArea = suggestion({ name: 'Ali', slot: '2026-12-20T09:00:00', areaMatch: false, score: 100 });
  const local = suggestion({ name: 'Usman', slot: '2026-12-20T10:00:00', areaMatch: true, score: 60 });

  assert.equal(
    selectAutomaticInstallationSuggestion([outsideArea, local], new Date('2026-12-20T12:00:00+05:00')).technician.name,
    'Usman',
  );
});

test('automatic installation scheduling ignores unavailable technicians', () => {
  const unavailable = suggestion({ name: 'Ali', slot: '2026-12-20T09:00:00', eligible: false, score: 100 });
  const available = suggestion({ name: 'Usman', slot: '2026-12-21T09:00:00', score: 40 });

  assert.equal(
    selectAutomaticInstallationSuggestion([unavailable, available], new Date('2026-12-20T12:00:00+05:00')).technician.name,
    'Usman',
  );
  assert.equal(selectAutomaticInstallationSuggestion([unavailable], new Date('2026-12-20T12:00:00+05:00')), null);
});
