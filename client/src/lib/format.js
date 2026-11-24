// Display helpers shared by all pages.
export const formatPKR = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;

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
  verified: 'Verified',
  rejected: 'Rejected',
};

export const PROPERTY_LABELS = {
  house: 'House',
  apartment: 'Apartment',
  shop: 'Shop',
  office: 'Office',
  factory: 'Factory',
  farm: 'Farm / tube well',
  other: 'Other',
};
