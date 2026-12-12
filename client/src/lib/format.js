// Display helpers for every interface: money (PKR), dates and times in Pakistan time,
// phone numbers, the labels for order and payment statuses, and estimate/order system names.
export const formatPKR = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;

// Date (optionally with time) in Pakistan time, e.g. "5 Dec 2026".
export const formatDate = (d, withTime = false) =>
  d
    ? new Date(d).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
        timeZone: 'Asia/Karachi',
      })
    : '—';

// Short weekday, date and time in Pakistan time, e.g. "Sat 5 Dec, 09:00".
export const formatDateTime = (d) =>
  d
    ? new Date(d).toLocaleString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Karachi',
      })
    : '—';

// <input type="datetime-local"> works in Pakistan time regardless of the browser's zone.
export function toPkInputValue(date) {
  if (!date) return '';
  const pk = new Date(new Date(date).getTime() + 5 * 3600000); // shift to UTC+5
  return pk.toISOString().slice(0, 16);
}
// Converts a datetime-local value (Pakistan time) to an ISO date for the API.
export const fromPkInputValue = (value) => (value ? new Date(`${value}:00+05:00`).toISOString() : '');

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "923001234567" -> "+92 300 1234567"
export const formatPhone = (p) => (p && /^92\d{10}$/.test(p) ? `+92 ${p.slice(2, 5)} ${p.slice(5)}` : p || '');

// "YYYY-MM-DD" in Pakistan time, shifted by whole days (for date inputs).
export function pkDateString(offsetDays = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(Date.now() + offsetDays * 86400000),
  );
}

export const ORDER_STEPS = [
  { status: 'pending', label: 'Order placed', hint: 'Waiting for your advance payment' },
  { status: 'payment_verified', label: 'Payment verified', hint: 'Advance payment confirmed' },
  { status: 'scheduled', label: 'Scheduled', hint: 'Technician and date assigned' },
  { status: 'in_progress', label: 'In progress', hint: 'Installation underway' },
  { status: 'completed', label: 'Completed', hint: 'System installed and warranty active' },
];

export const ORDER_STATUS_LABELS = {
  pending: 'Pending',
  payment_verified: 'Payment verified',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS = {
  not_submitted: 'Advance due',
  submitted: 'Awaiting verification',
  partially_paid: 'Partially paid',
  verified: 'Verified',
  fully_paid: 'Paid in full',
  rejected: 'Rejected',
};

// Ticket steps for the timeline (Open -> In review -> Visit scheduled -> Resolved -> Closed).
export const TICKET_STEPS = [
  { key: 'open', label: 'Open' },
  { key: 'in_review', label: 'In review' },
  { key: 'visit_scheduled', label: 'Visit scheduled' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'closed', label: 'Closed' },
];
export const TICKET_STATUS_LABELS = Object.fromEntries(TICKET_STEPS.map((s) => [s.key, s.label]));

// Complaint categories (same keys as the server Ticket model).
export const TICKET_CATEGORY_LABELS = {
  no_power: 'No power',
  low_output: 'Low output',
  inverter_error: 'Inverter error',
  panel_damage: 'Panel damage',
  wiring: 'Wiring / electrical',
  billing: 'Billing',
  other: 'Other',
};

// Technician job (appointment) statuses.
export const JOB_STATUS_LABELS = {
  scheduled: 'Scheduled',
  en_route: 'On the way',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  missed: 'Missed',
};

// Google Maps link for a job: the saved map link, or a search for its address.
export const jobMapUrl = (job) =>
  job?.location?.mapUrl || (job?.location?.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.location.address)}` : '');

export const PROPERTY_LABELS = {
  house: 'House',
  apartment: 'Apartment',
  shop: 'Shop',
  office: 'Office',
  factory: 'Factory',
  farm: 'Farm / tube well',
  other: 'Other',
};

// Option cards of an estimate ("Full coverage" and "Best value" / "Best within your budget").
// Quotes saved before options existed only have the recommended package.
export function estimateOptions(result) {
  if (!result) return [];
  if (result.options?.length) return result.options;
  return [
    {
      key: 'recommended',
      title: 'Recommended',
      custom: false,
      name: result.package?.name || `${result.recommendedKw} kW system`,
      capacityKw: result.recommendedKw,
      price: result.estimatedPrice,
      monthlyGeneration: result.estimatedMonthlyGeneration,
      coveragePercent: result.coveragePercent,
      package: result.package,
    },
  ];
}

// The option card a saved quote was saved with.
export function chosenOption(quote) {
  const options = estimateOptions(quote?.result);
  return options.find((o) => o.key === quote?.selectedOption) || options[0];
}

// What an order is for: the custom system ("Custom 4 kW system") or the package name.
export const systemName = (order) => order?.system?.name || order?.package?.name;
// Size of an order's system in kW.
export const systemKw = (order) => order?.system?.capacityKw ?? order?.package?.capacityKw;

// Days left as a short phrase ("3 years 2 months", "45 days").
export function daysLeftText(days) {
  if (days <= 0) return 'Ended';
  if (days < 60) return `${days} day${days === 1 ? '' : 's'} left`;
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return `${years ? `${years} year${years > 1 ? 's' : ''} ` : ''}${months ? `${months} month${months > 1 ? 's' : ''}` : ''}`.trim() + ' left';
}
