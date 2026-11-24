// Date helpers in Pakistan time (Asia/Karachi, UTC+5, no daylight saving).
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' });

// "YYYY-MM-DD" for today in Pakistan, optionally shifted by whole days.
export function pkDateString(offsetDays = 0) {
  return ymd.format(new Date(Date.now() + offsetDays * 86400000));
}

// Stores a calendar date as noon Pakistan time so it never shifts a day in other time zones.
export function pkDateFromString(value) {
  return new Date(`${value}T12:00:00+05:00`);
}
