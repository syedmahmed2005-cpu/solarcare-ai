// Scheduling engine (orders module, CLAUDE.md section 7): ranks technicians for an
// installation by service area, skills, availability and workload, finds each one's earliest
// free slot (Pakistan time) and checks that a chosen slot is free. findFreeSlots lists the next
// free service-visit times (used by the WhatsApp technician booking).
import User from '../models/User.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Appointment from '../models/Appointment.js';
import { pkDateString } from '../utils/helpers.js';

export const INSTALLATION_HOURS = 6;
export const SERVICE_VISIT_HOURS = 3;
const SEARCH_DAYS = 30;
// Parts of the day a customer can ask for (Pakistan hours; the visit starts inside the window).
export const VISIT_WINDOWS = { morning: { from: 9, to: 12 }, afternoon: { from: 12, to: 15 }, evening: { from: 15, to: 18 } };
const ACTIVE_STATUSES = ['scheduled', 'en_route', 'in_progress'];

// Score weights (total 100)
const W = { area: 35, skills: 20, availability: 30, workload: 15 };

// ---- Pakistan-time date helpers (UTC+5, no daylight saving) ----
const pkDate = (ymd, hour = 0, minute = 0) =>
  new Date(`${ymd}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:00`);
// Adds whole days to a "YYYY-MM-DD" date.
export const addDays = (ymd, n) => new Date(pkDate(ymd, 12).getTime() + n * 86400000).toISOString().slice(0, 10);
// Day of the week (0 = Sunday) of a "YYYY-MM-DD" date.
export const weekday = (ymd) => pkDate(ymd, 12).getUTCDay(); // 0 = Sunday
// Date object -> "YYYY-MM-DD" in Pakistan time.
export const toPkYmd = (date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
// Hour of the day in Pakistan time (with minutes as a fraction).
const pkHour = (date) => (date.getUTCHours() + 5) % 24 + date.getUTCMinutes() / 60;
// Number of days from date a to date b.
const diffDays = (a, b) => Math.round((pkDate(b, 12) - pkDate(a, 12)) / 86400000);

// Skills an installation needs (required) and skills that help (preferred).
export function requiredSkills(pkg) {
  const required = ['installation'];
  const preferred = ['wiring'];
  if (pkg?.battery?.capacityKwh) preferred.push('battery', 'inverter');
  else preferred.push('inverter');
  preferred.push('net-metering');
  return { required, preferred };
}

// Lower-case letters and digits only, for comparing area names.
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// True when the order's area matches one of the technician's service areas.
export function areaMatches(serviceAreas = [], area = '') {
  const a = norm(area);
  if (!a) return false;
  return serviceAreas.some((s) => {
    const n = norm(s);
    return n && (a.includes(n) || n.includes(a));
  });
}

// Earliest start on `ymd` (not before `minHour`) that fits `hours` without overlapping existing jobs.
function firstFreeStart(ymd, dayJobs, availability, hours, minHour = 0) {
  const { startHour = 9, endHour = 18, maxJobsPerDay = 3 } = availability || {};
  if (dayJobs.length >= maxJobsPerDay) return null;
  const busy = dayJobs
    .map((j) => ({ from: pkHour(j.scheduledAt), to: pkHour(j.scheduledAt) + (j.durationHours || INSTALLATION_HOURS) }))
    .sort((x, y) => x.from - y.from);
  let start = Math.max(startHour, minHour);
  for (const b of busy) {
    if (start + hours <= b.from) break;
    start = Math.max(start, b.to);
  }
  // Round up to the next half hour.
  start = Math.ceil(start * 2) / 2;
  if (start + hours > endHour) return null;
  return pkDate(ymd, Math.floor(start), (start % 1) * 60);
}

// True when the technician is on leave on that date.
function isOnLeave(profile, ymd) {
  return (profile.leaveDays || []).some((d) => toPkYmd(new Date(d)) === ymd);
}

// Active technicians with their profile and their open jobs per Pakistan day, from today until `toYmd`.
async function loadTechnicianCalendars(toYmd, excludeAppointmentId = null) {
  const techs = await User.find({ role: 'technician', isActive: true }).lean();
  const profiles = await TechnicianProfile.find({ user: { $in: techs.map((t) => t._id) } }).lean();
  const profileOf = Object.fromEntries(profiles.map((p) => [String(p.user), p]));
  const appts = await Appointment.find({
    technician: { $in: techs.map((t) => t._id) },
    status: { $in: ACTIVE_STATUSES },
    scheduledAt: { $gte: pkDate(pkDateString(0)), $lt: pkDate(addDays(toYmd, 1)) },
    ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
  }).lean();
  return techs.map((tech) => {
    const jobs = appts.filter((a) => String(a.technician) === String(tech._id));
    const byDay = {};
    for (const a of jobs) (byDay[toPkYmd(new Date(a.scheduledAt))] ||= []).push(a);
    return { tech, profile: profileOf[String(tech._id)] || { skills: [], serviceAreas: [], availability: {} }, jobs, byDay };
  });
}

/**
 * Suggests technicians for an order.
 * @returns {Promise<Array>} ranked suggestions (eligible first)
 */
export async function suggestTechnicians(order, pkg, { hours = INSTALLATION_HOURS, skills, preferredYmd } = {}) {
  const tomorrow = pkDateString(1);
  // Service visits pass their own preferred day; installations use the order's preferred date.
  const preferred = preferredYmd || (order.preferredDate ? toPkYmd(new Date(order.preferredDate)) : tomorrow);
  const fromYmd = preferred > tomorrow ? preferred : tomorrow;
  const toYmd = addDays(fromYmd, SEARCH_DAYS);
  // Installations use the package's skills; service visits pass the complaint's skills.
  const { required, preferred: preferredSkills } = skills || requiredSkills(pkg);

  // All active appointments in the search window (plus the coming week for workload).
  const calendars = await loadTechnicianCalendars(toYmd);

  const suggestions = calendars.map(({ tech, profile, jobs: mine, byDay }) => {
    // Earliest free slot
    let slot = null;
    for (let i = 0; i <= SEARCH_DAYS && !slot; i += 1) {
      const ymd = addDays(fromYmd, i);
      const workDays = profile.availability?.workDays || [1, 2, 3, 4, 5, 6];
      if (!workDays.includes(weekday(ymd)) || isOnLeave(profile, ymd)) continue;
      slot = firstFreeStart(ymd, byDay[ymd] || [], profile.availability, hours);
    }

    const missingSkills = required.filter((s) => !profile.skills?.includes(s));
    const matchedPreferred = preferredSkills.filter((s) => profile.skills?.includes(s));
    const inArea = areaMatches(profile.serviceAreas, order.address?.area) || areaMatches(profile.serviceAreas, order.address?.line1);
    const nextWeekJobs = mine.filter((a) => new Date(a.scheduledAt) < pkDate(addDays(pkDateString(0), 7))).length;
    const weeklyCapacity = (profile.availability?.maxJobsPerDay || 3) * (profile.availability?.workDays?.length || 6);

    const daysLate = slot ? diffDays(preferred, toPkYmd(slot)) : null;
    const score = {
      area: inArea ? W.area : 0,
      skills: missingSkills.length ? 0 : Math.round(W.skills * (matchedPreferred.length / preferredSkills.length)),
      availability: slot ? Math.max(0, W.availability - 3 * Math.max(0, daysLate)) : 0,
      workload: Math.round(W.workload * Math.max(0, 1 - nextWeekJobs / weeklyCapacity)),
    };
    const total = score.area + score.skills + score.availability + score.workload;

    const reasons = [];
    reasons.push(inArea ? `Covers ${order.address?.area}` : `Outside service area (${(profile.serviceAreas || []).join(', ') || 'none set'})`);
    if (missingSkills.length) reasons.push(`Missing required skill: ${missingSkills.join(', ')}`);
    else reasons.push(`Skills: ${(profile.skills || []).join(', ')}`);
    reasons.push(slot ? (daysLate <= 0 ? 'Free on the preferred date' : `Free ${daysLate} day${daysLate > 1 ? 's' : ''} after the preferred date`) : `No free slot in the next ${SEARCH_DAYS} days`);
    reasons.push(`${nextWeekJobs} job${nextWeekJobs === 1 ? '' : 's'} in the next 7 days`);

    return {
      technician: { _id: tech._id, name: tech.name, phone: tech.phone, email: tech.email },
      skills: profile.skills || [],
      serviceAreas: profile.serviceAreas || [],
      eligible: !missingSkills.length && Boolean(slot),
      areaMatch: inArea,
      missingSkills,
      earliestSlot: slot,
      nextWeekJobs,
      score: total,
      breakdown: score,
      reasons,
    };
  });

  return suggestions.sort(
    (a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score || (a.earliestSlot || Infinity) - (b.earliestSlot || Infinity),
  );
}

// Chooses the safest automatic installation assignment from the ranked engine output.
// A technician free on the customer's preferred date always wins; service-area match,
// engine score and then the earliest time break ties. Later dates remain a fallback so
// an order does not wait for an administrator merely because the preferred day is full.
export function selectAutomaticInstallationSuggestion(suggestions = [], preferredDate) {
  const preferredYmd = preferredDate ? toPkYmd(new Date(preferredDate)) : '';
  return [...suggestions]
    .filter((suggestion) => suggestion.eligible && suggestion.earliestSlot)
    .sort((a, b) => {
      const aPreferred = preferredYmd && toPkYmd(new Date(a.earliestSlot)) === preferredYmd;
      const bPreferred = preferredYmd && toPkYmd(new Date(b.earliestSlot)) === preferredYmd;
      return Number(bPreferred) - Number(aPreferred)
        || Number(b.areaMatch) - Number(a.areaMatch)
        || (b.score || 0) - (a.score || 0)
        || new Date(a.earliestSlot) - new Date(b.earliestSlot);
    })[0] || null;
}

// Checks that a technician can take a job at `start` (working day, hours, no overlap, daily limit).
// `excludeAppointmentId` ignores the job being moved when rescheduling.
export async function checkSlotFree(technicianId, start, hours = INSTALLATION_HOURS, excludeAppointmentId = null) {
  const profile = await TechnicianProfile.findOne({ user: technicianId }).lean();
  const ymd = toPkYmd(start);
  const availability = profile?.availability || {};
  const workDays = availability.workDays || [1, 2, 3, 4, 5, 6];
  if (!workDays.includes(weekday(ymd))) return 'The technician does not work on that day';
  if (profile && isOnLeave(profile, ymd)) return 'The technician is on leave that day';
  const h = pkHour(start);
  if (h < (availability.startHour ?? 9) || h + hours > (availability.endHour ?? 18)) {
    return `Choose a start time between ${availability.startHour ?? 9}:00 and ${(availability.endHour ?? 18) - hours}:00`;
  }
  const dayJobs = await Appointment.find({
    technician: technicianId,
    status: { $in: ACTIVE_STATUSES },
    scheduledAt: { $gte: pkDate(ymd), $lt: pkDate(addDays(ymd, 1)) },
    ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
  }).lean();
  if (dayJobs.length >= (availability.maxJobsPerDay || 3)) return 'The technician already has the maximum number of jobs that day';
  const overlaps = dayJobs.some((j) => {
    const from = pkHour(new Date(j.scheduledAt));
    const to = from + (j.durationHours || INSTALLATION_HOURS);
    return h < to && from < h + hours;
  });
  return overlaps ? 'The technician has another job at that time' : null;
}

/**
 * Picks free service-visit slots from technician calendars (no database access, so it is testable).
 * For each day from `fromYmd` and each part of the day (or only `window`), the first free start of
 * the best technician: required skills, then service area, then fewer open jobs. Soonest first.
 * @returns {Array<{ start: Date, technician: { _id, name, phone }, areaMatch: boolean }>}
 */
export function pickFreeSlots(
  calendars,
  { fromYmd, days = SEARCH_DAYS, hours = SERVICE_VISIT_HOURS, window = null, skills = null, address = {}, limit = 3, strictSkills = false },
) {
  const required = skills?.required || [];
  const skilled = calendars.filter((c) => required.every((skill) => c.profile.skills?.includes(skill)));
  const pool = skilled.length || strictSkills ? skilled : calendars; // strict customer bookings never assign an unqualified technician
  const windows = window ? [window] : Object.values(VISIT_WINDOWS);
  const slots = [];
  for (let i = 0; i < days && slots.length < limit; i += 1) {
    const ymd = addDays(fromYmd, i);
    const byStart = new Map();
    for (const c of pool) {
      const workDays = c.profile.availability?.workDays || [1, 2, 3, 4, 5, 6];
      if (!workDays.includes(weekday(ymd)) || isOnLeave(c.profile, ymd)) continue;
      const areaMatch = areaMatches(c.profile.serviceAreas, address?.area) || areaMatches(c.profile.serviceAreas, address?.line1);
      for (const part of windows) {
        const start = firstFreeStart(ymd, c.byDay[ymd] || [], c.profile.availability, hours, part.from);
        if (!start || pkHour(start) >= part.to) continue;
        const current = byStart.get(start.getTime());
        const better = !current || (areaMatch && !current.areaMatch) || (areaMatch === current.areaMatch && c.jobs.length < current.jobs);
        if (better) byStart.set(start.getTime(), { start, technician: { _id: c.tech._id, name: c.tech.name, phone: c.tech.phone }, areaMatch, jobs: c.jobs.length });
      }
    }
    slots.push(...[...byStart.values()].sort((a, b) => a.start - b.start));
  }
  return slots.slice(0, limit).map(({ jobs, ...slot }) => slot);
}

// The next free service-visit slots from a day onwards (see pickFreeSlots for the options).
export async function findFreeSlots(options) {
  const calendars = await loadTechnicianCalendars(addDays(options.fromYmd, options.days || SEARCH_DAYS), options.excludeAppointmentId);
  return pickFreeSlots(calendars, options);
}
