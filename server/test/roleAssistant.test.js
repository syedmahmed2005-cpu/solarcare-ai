import test from 'node:test';
import assert from 'node:assert/strict';
import { isStaffDataQuestion, parseRoleAssistantDate, staffFallbackAnswer, technicianAppointmentFilter } from '../src/services/roleAssistant.js';

test('role assistant parses common Pakistan schedule dates without a database', () => {
  const today = '2026-12-16';
  assert.equal(parseRoleAssistantDate('appointments today', today), '2026-12-16');
  assert.equal(parseRoleAssistantDate('show tomorrow jobs', today), '2026-12-17');
  assert.equal(parseRoleAssistantDate('yesterday summary', today), '2026-12-15');
  assert.equal(parseRoleAssistantDate('summary for 21/12/2026', today), '2026-12-21');
  assert.equal(parseRoleAssistantDate('summary for 2026-12-25', today), '2026-12-25');
  assert.equal(parseRoleAssistantDate('summary for 2026-02-31', today), null);
});

test('staff data intent recognises operational questions', () => {
  assert.equal(isStaffDataQuestion('Tell me my appointments for tomorrow'), true);
  assert.equal(isStaffDataQuestion('Give me the payment and inventory summary'), true);
  assert.equal(isStaffDataQuestion('Write a poem about Lahore'), false);
});

test('technician appointment database filter is always scoped to that technician', () => {
  const start = new Date('2026-12-20T00:00:00+05:00');
  const end = new Date('2026-12-21T00:00:00+05:00');
  assert.deepEqual(technicianAppointmentFilter('tech-7', start, end), {
    technician: 'tech-7',
    status: { $ne: 'cancelled' },
    scheduledAt: { $gte: start, $lt: end },
  });
});

test('technician fallback returns only assigned appointment facts', () => {
  const account = {
    role: 'technician',
    requestedDate: '2026-12-20',
    workload: { upcoming: 2, overdue: 1, completedThisMonth: 5 },
    appointments: [{
      scheduledAt: 'Sun, 20 Dec 2026, 10:00', type: 'installation', customerName: 'Ali',
      orderCode: 'SC-2026-0042', ticketId: '', status: 'scheduled', address: 'Johar Town',
    }],
  };
  const answer = staffFallbackAnswer('appointments on 20/12/2026', account).answer;
  assert.match(answer, /SC-2026-0042/);
  assert.match(answer, /Ali/);
  assert.doesNotMatch(answer, /another technician/i);
  assert.equal(staffFallbackAnswer('how many overdue jobs?', account).answer, 'You currently have 1 overdue assigned job(s).');
});

test('admin fallback produces dated summaries and focused attention answers', () => {
  const account = {
    role: 'admin',
    requestedDate: '2026-12-16',
    dailySummary: {
      orders: { count: 3, valuePkr: 1500000 },
      verifiedPayments: { count: 2, amountPkr: 450000 },
      appointments: { total: 4, byStatus: { scheduled: 3, completed: 1 } },
      ticketsCreated: 2,
    },
    currentAttention: { openTickets: 5, pendingPayments: 2, lowStockCount: 1 },
    lowStock: [{ name: 'Panel 550W', sku: 'PAN-550', available: 2, unit: 'pcs', reorderQuantity: 20 }],
    appointments: [],
  };
  const summary = staffFallbackAnswer('give me today summary', account).answer;
  assert.match(summary, /Admin summary for 2026-12-16/);
  assert.match(summary, /1,500,000 PKR/);
  assert.match(summary, /5 open tickets/);
  const stock = staffFallbackAnswer('which inventory is low?', account).answer;
  assert.match(stock, /PAN-550/);
  assert.match(stock, /reorder 20/);
  const payments = staffFallbackAnswer('show pending payment backlog', account).answer;
  assert.match(payments, /2 submitted payment/);
});

test('admin question about payments and stock together gets both answers', () => {
  const account = {
    role: 'admin',
    requestedDate: '2026-12-17',
    dailySummary: {},
    currentAttention: { pendingPayments: 2 },
    lowStock: [{ name: 'Hybrid inverter 10 kW', sku: 'INV-HY-10K', available: 0, unit: 'pcs', reorderQuantity: 10 }],
  };
  const { answer } = staffFallbackAnswer('How many payments and low-stock items need attention?', account);
  assert.match(answer, /2 submitted payment/);
  assert.match(answer, /INV-HY-10K/);
});
