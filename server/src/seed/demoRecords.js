// The demo story as plain data (used by seed/demoData.js): people, suppliers, stock, orders, tickets
// and saved estimates. Every number in created / install / due / day is "days before the demo day"
// (negative = after it). Phones are in the blocked 923451140xxx range.

export const alias = (name) => `syedmahmed2005+${name}@gmail.com`;

export const CUSTOMERS = [
  { key: 'fatima', name: 'Fatima Noor', phone: '923451140001', line1: 'House 88, Street 12, Phase 5', area: 'DHA' }, // the WhatsApp demo customer
  { key: 'hamza', name: 'Hamza Sheikh', phone: '923451140002', line1: 'House 21, Block B2', area: 'Johar Town' },
  { key: 'zainab', name: 'Zainab Qureshi', phone: '923451140003', line1: 'Flat 4, 12 Main Boulevard', area: 'Gulberg' },
  { key: 'bilal', name: 'Bilal Chaudhry', phone: '923451140004', line1: 'House 9, Street 3', area: 'Model Town' },
  { key: 'maryam', name: 'Maryam Iqbal', phone: '923451140005', line1: 'House 140, Sector C', area: 'Bahria Town' },
  { key: 'usama', name: 'Usama Farooq', phone: '923451140006', line1: 'House 52, Block F', area: 'Wapda Town' },
  { key: 'hira', name: 'Hira Siddiqui', phone: '923451140007', line1: 'House 17, Block K', area: 'Valencia' },
  { key: 'tariq', name: 'Tariq Mehmood', phone: '923451140008', line1: 'House 6, Street 9', area: 'Cantt' },
  { key: 'sana', name: 'Sana Rafiq', phone: '923451140009', line1: 'House 31, Block H3', area: 'Johar Town' },
  { key: 'kamran', name: 'Kamran Butt', phone: '923451140010', line1: 'House 74, Block A1', area: 'Township' },
  { key: 'nadia', name: 'Nadia Aslam', phone: '923451140011', line1: 'House 5, Ahmed Block', area: 'Garden Town' },
  { key: 'omar', name: 'Omar Javed', phone: '923451140012', line1: 'House 118, Huma Block', area: 'Iqbal Town' },
  { key: 'rabia', name: 'Rabia Anwar', phone: '923451140013', line1: 'House 40, Street 8', area: 'Model Town' },
  { key: 'saad', name: 'Saad Malik', phone: '923451140015', line1: 'Shop 14, Main Market', area: 'Shadman' },
  { key: 'khadija', name: 'Khadija Yousaf', phone: '923451140017', line1: 'House 2, Street 21, Phase 3', area: 'DHA' },
  { key: 'danish', name: 'Danish Rafi', phone: '923451140018', line1: 'House 63, Block C', area: 'Faisal Town' },
  { key: 'imran', name: 'Imran Yaqoob', phone: '923451140019', line1: 'House 29, Block G', area: 'Wapda Town' },
];

// A guest who booked on WhatsApp for a system SolarCare did not install (no website login).
export const WHATSAPP_GUEST = { name: 'Bushra Nawaz', phone: '923451140014', address: { line1: 'House 12, Street 2, Block Z', area: 'Samanabad', city: 'Lahore' } };

// The third technician (Ali Raza and Usman Tariq come from the main seed).
export const HASSAN = {
  name: 'Hassan Javed',
  email: 'hassan.tech@solarcare.test',
  phone: '923451140103',
  address: { line1: 'House 33, Block D', area: 'Faisal Town', city: 'Lahore' },
  profile: { skills: ['installation', 'inverter', 'wiring', 'maintenance'], serviceAreas: ['Cantt', 'Faisal Town', 'Iqbal Town', 'Samanabad', 'Shadman', 'Valencia'] },
};

export const SUPPLIERS = [
  { name: 'Lahore Solar Traders', phone: '923451140201', email: alias('supplier-panels'), notes: 'Panels, mounting structure and cables. Delivery in 2 to 3 days.' },
  { name: 'PowerLine Inverters', phone: '923451140202', email: alias('supplier-inverters'), notes: 'Hybrid and on-grid inverters, lithium batteries.' },
];

// Stock still available after the orders (opening stock = this + the parts those orders use).
// Low on purpose: 10 kW inverter (Usama's order waits for it), AC cable, 10 kWh battery.
export const AVAILABLE_AFTER = {
  'PNL-585-NB': 96, 'INV-OG-3K': 5, 'INV-HY-3K': 5, 'INV-HY-5K': 7, 'INV-HY-6K': 6, 'INV-HY-8K': 5, 'INV-HY-10K': 0, 'INV-HY-12K': 3,
  'INV-OG-15K': 2, 'BAT-LFP-5': 9, 'BAT-LFP-10': 2, 'STR-GI-KW': 85, 'CBL-DC-6': 780, 'CBL-AC-10': 120, 'ACC-MC4': 210, 'PRT-DCB': 14, 'PRT-EARTH': 13,
};

// Orders, oldest first: every stage of the timeline. `units` = system designed by the estimator from
// the monthly units, otherwise a package. `full` = paid in full, `due` = due date of the open balance.
export const ORDERS = [
  { c: 'rabia', pkg: 'Starter 3 kW', created: 320, stage: 'completed', tech: 'ali', install: 306, full: true, oneYearWarranty: true, stars: 4, text: 'Good service and they explained the app well.', themes: ['communication'] },
  { c: 'kamran', pkg: 'Home 5 kW', created: 165, stage: 'completed', tech: 'usman', install: 156, full: true, stars: 5, text: 'Very neat installation, finished in one day. My bill dropped a lot.', themes: ['clean work', 'speed'] },
  { c: 'nadia', pkg: 'Family 8 kW', created: 138, stage: 'completed', tech: 'ali', install: 128, full: true, stars: 5, text: 'Professional team. The wiring is clean and the monitoring works perfectly.', themes: ['technical skill', 'clean work'] },
  { c: 'omar', units: 620, created: 118, stage: 'completed', tech: 'hassan', install: 107, full: true, stars: 4, text: 'Good work. Arrived a little late but the result is fine.', themes: ['punctuality', 'technical skill'] },
  { c: 'danish', pkg: 'Starter 3 kW', created: 101, stage: 'completed', tech: 'usman', install: 92, full: true, stars: 5, text: 'Polite technician and quick work.', themes: ['communication', 'speed'] },
  { c: 'zainab', pkg: 'Family 8 kW', created: 84, stage: 'completed', tech: 'ali', install: 75, full: true, stars: 4, text: 'Happy with the system. Cables on the side wall could be tidier.', themes: ['clean work'] },
  { c: 'fatima', pkg: 'Family 8 kW', created: 72, stage: 'completed', tech: 'ali', install: 62, full: true, stars: 5, text: 'Excellent from the first call to the final test. Highly recommended.', themes: ['communication', 'technical skill'] },
  { c: 'saad', pkg: 'Commercial 15 kW', created: 58, stage: 'completed', tech: 'hassan', install: 48, full: true, stars: 3, text: 'The work was fine but it took two extra hours and some cable ends were left on the roof.', themes: ['speed', 'clean work'] },
  { c: 'tariq', pkg: 'Home 5 kW', created: 47, stage: 'completed', tech: 'usman', install: 38, due: 8, stars: 2, text: 'The technician came three hours late and left the roof untidy. The system works though.', themes: ['punctuality', 'clean work'], source: 'whatsapp' },
  { c: 'khadija', pkg: 'Premium 10 kW', created: 33, stage: 'completed', tech: 'ali', install: 24, due: -12, stars: 5, text: 'Great team. They finished the battery backup the same day.', themes: ['speed', 'technical skill'], source: 'whatsapp' },
  { c: 'hamza', units: 640, created: 11, stage: 'in_progress', tech: 'hassan', install: 0 },
  { c: 'ayesha', pkg: 'Home 5 kW', created: 9, stage: 'scheduled', tech: 'usman', install: -1 },
  { c: 'saad', pkg: 'Family 8 kW', created: 8, stage: 'scheduled', tech: 'hassan', install: -2, line1: 'House 8, Street 5' },
  { c: 'imran', pkg: 'Starter 3 kW', created: 6, stage: 'rejected' },
  { c: 'maryam', pkg: 'Home 5 kW', created: 5, stage: 'partially_paid' },
  { c: 'usama', pkg: 'Premium 10 kW', created: 4, stage: 'payment_verified' },
  { c: 'hira', pkg: 'Starter 3 kW', created: 3, stage: 'proof_submitted' },
  { c: 'bilal', units: 900, created: 2, stage: 'pending' },
];

// Saved estimates that are not ordered: [customer, monthly units, days ago]. Sana is the new lead.
export const SAVED_QUOTES = [['sana', 520, 1], ['omar', 1250, 2], ['hira', 450, 6]];

// Tickets, oldest first. A visit with `work` is completed and resolves the ticket. Open visits start the
// day after the demo day, so the demo works at any hour. Two days after it, the morning is full for
// maintenance (Usman visits Nadia, Hassan installs for Saad), so the bot has to offer other times.
export const TICKETS = [
  {
    c: 'nadia', category: 'low_output', created: 60, status: 'closed',
    description: 'Daily generation is around 20% lower than in the first weeks, even on clear days.',
    summary: 'Output about 20% lower than at commissioning on clear days.',
    visit: { tech: 'usman', day: 57, hour: 13, work: 'Dust and bird droppings on the lower row. Cleaned all panels and tightened two MC4 connectors. Output is back to normal.', photos: ['panels-dusty', 'roof-panels'] },
    review: { stars: 5, text: 'Quick visit, the problem was fixed the same day.', themes: ['speed', 'technical skill'] },
  },
  {
    c: 'kamran', category: 'inverter_error', created: 34, status: 'closed',
    description: 'The inverter shows a grid fault in the evening and restarts by itself.',
    summary: 'Grid-fault code on the inverter in the evening, restarts by itself.',
    visit: { tech: 'hassan', day: 31, hour: 10, work: 'Grid voltage was above the inverter limit in the evening. Corrected the voltage window and updated the firmware.', photos: ['inverter-wall'] },
    review: { stars: 2, text: 'Problem solved but I had to call three times before someone came.', themes: ['communication', 'punctuality'], source: 'whatsapp' },
  },
  {
    // Newest completed job of the WhatsApp demo customer: the rating request is out, no rating yet.
    c: 'fatima', category: 'low_output', created: 5, status: 'resolved',
    description: 'The app shows less production than last month although the days were sunny.',
    summary: 'Lower production than last month on sunny days.',
    visit: { tech: 'usman', day: 2, hour: 10, work: 'Cleaned the panels and checked every string. All strings give normal current again.', photos: ['panels-dusty', 'roof-panels'] },
  },
  {
    // Older than the 48-hour limit: shown as overdue.
    c: 'omar', category: 'billing', created: 4, status: 'in_review',
    description: 'How do I apply for the net-metering connection with LESCO, and which papers do you need from me?',
    summary: 'Customer asks how to apply for net metering and which documents are needed.',
    reply: 'Thank you for asking. Please keep a copy of your CNIC and your latest LESCO bill ready. We are checking your sanctioned load and will answer here.',
  },
  {
    c: 'nadia', category: 'panel_damage', created: 3, status: 'visit_scheduled', photos: ['panel-cracked'],
    description: 'One panel in the front row is cracked after the storm. There is no smoke or smell.',
    summary: 'One front-row panel cracked after a storm, no sign of danger.',
    visit: { tech: 'usman', day: -2, hour: 9 }, confirmed: true,
  },
  {
    c: 'kamran', category: 'inverter_error', created: 2, status: 'visit_scheduled',
    description: 'The inverter beeps and shows error F56 since this morning. The house runs on the grid.',
    summary: 'Inverter beeping with error F56, house on grid supply.',
    visit: { tech: 'ali', day: -1, hour: 15 }, confirmed: true,
  },
  {
    c: 'khadija', category: 'low_output', created: 1, hour: 9, status: 'open',
    description: 'Production has been about half of the normal level for two days.',
    summary: 'Production at about half of the normal level for two days.',
    linked: 'I am writing again: the system still gives only half of the normal units.',
  },
  {
    c: 'zainab', category: 'wiring', created: 1, hour: 11, status: 'visit_scheduled', source: 'bot', safety: 'Sparks and a burning smell near the DC breaker box',
    description: 'I saw sparks and there is a burning smell near the DC breaker box.',
    summary: 'Safety report: sparks and burning smell at the DC breaker box.',
    escalation: 'The customer reported sparks and a burning smell. Self-service was stopped and a technician visit was booked.',
    steps: ['Told the customer to switch the system off and keep away from the box'],
    visit: { tech: 'usman', day: -1, hour: 15, auto: true }, // after Ayesha's installation
  },
  {
    c: 'guest', category: 'no_power', created: 1, hour: 13, status: 'visit_scheduled', source: 'whatsapp',
    description: 'System from another company. No power from the solar since yesterday, the inverter screen is off.',
    summary: 'System installed by another company has no solar power, inverter screen is off.',
    visit: { tech: 'hassan', day: -1, hour: 12 }, confirmed: true,
  },
];
