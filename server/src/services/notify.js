// Notification service: the ONLY place that sends email (Brevo HTTP API); WhatsApp is sent by
// n8n. Used by every module and by n8n through POST /api/internal/email/send. Sending never throws; every attempt is logged in
// Notification, and demo *.test addresses are skipped.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cloudinary from '../config/cloudinary.js';
import { config } from '../config/env.js';
import Notification from '../models/Notification.js';
import Setting from '../models/Setting.js';
import { renderEmail, renderText, formatPKR, formatDate } from './emailTemplates.js';
import { PAYMENT_EMAIL_ATTEMPTS, PAYMENT_RETRY_COOLDOWN_SECONDS } from './paymentFlow.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PUBLIC_ID = 'solarcare/brand/logo-mark';
// Website address used in email links.
const clientUrl = () => config.clientUrl;

// Upload the logo to Cloudinary once (if missing) and return a PNG URL for emails.
let logoPromise;
// Uploads the logo to Cloudinary once (if missing) and returns its PNG URL.
export function getLogoUrl() {
  if (!logoPromise) {
    logoPromise = (async () => {
      try {
        await cloudinary.api.resource(LOGO_PUBLIC_ID);
      } catch {
        await cloudinary.uploader.upload(path.resolve(__dirname, '../assets/logo-mark.svg'), {
          public_id: LOGO_PUBLIC_ID,
          overwrite: true,
          resource_type: 'image',
        });
      }
      return cloudinary.url(LOGO_PUBLIC_ID, { secure: true, format: 'png', width: 96, height: 96, crop: 'fit' });
    })().catch((err) => {
      logoPromise = undefined; // retry next time
      console.warn('[notify] logo upload failed:', err.message);
      return '';
    });
  }
  return logoPromise;
}

// Demo accounts use the reserved .test domain, which can never receive email.
const isUndeliverable = (email) => !email || /\.test$/i.test(email.trim());

// Sends one email with Brevo and logs it; never throws.
export async function sendEmail({ to, toName, subject, html, text, type, userId, payload }) {
  const log = { user: userId, channel: 'email', type, to, payload };

  if (isUndeliverable(to)) {
    console.log(`[notify] skipped ${type} email to ${to || '(none)'} (demo/undeliverable address)`);
    return Notification.create({ ...log, status: 'skipped', error: 'Undeliverable demo address' }).catch(() => null);
  }
  if (!config.brevo.apiKey || !config.brevo.senderEmail) {
    console.warn(`[notify] skipped ${type} email: Brevo is not configured`);
    return Notification.create({ ...log, status: 'skipped', error: 'Brevo not configured' }).catch(() => null);
  }

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.brevo.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: config.brevo.senderName, email: config.brevo.senderEmail },
        to: [{ email: to, ...(toName ? { name: toName } : {}) }],
        subject,
        htmlContent: html,
        textContent: text,
        tags: [type],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Brevo HTTP ${res.status}`);
    console.log(`[notify] sent ${type} email to ${to}`);
    return Notification.create({ ...log, status: 'sent', providerId: data.messageId }).catch(() => null);
  } catch (err) {
    console.error(`[notify] ${type} email to ${to} failed:`, err.message);
    return Notification.create({ ...log, status: 'failed', error: err.message }).catch(() => null);
  }
}

// Builds the themed email (HTML + text) and sends it.
async function sendTemplated({ to, toName, userId, type, subject, payload, content }) {
  const logoUrl = await getLogoUrl();
  return sendEmail({
    to,
    toName,
    userId,
    type,
    subject,
    payload,
    html: renderEmail({ logoUrl, ...content }),
    text: renderText(content),
  });
}

// One line with the bank details for the advance payment.
function paymentAccountsText(accounts = []) {
  if (!accounts.length) return 'Our team will share the payment account details with you.';
  return `Send the advance to: ${accounts.map((a) => [a.method, a.title, `Account ${a.account}`, a.iban ? `IBAN ${a.iban}` : ''].filter(Boolean).join(' — ')).join(' | ')}`;
}

// ---------- Event emails ----------

// Order placed -> customer
export async function notifyOrderPlaced({ order, customer, pkg }) {
  const { paymentAccounts } = await Setting.getMany(['paymentAccounts']);
  const payUrl = `${clientUrl()}/customer/orders/${order.orderId}/payment`;
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'order_placed',
    subject: `Order ${order.orderId} received — next step: advance payment`,
    payload: { orderId: order.orderId },
    content: {
      preheader: `Your order ${order.orderId} for the ${pkg.name} has been received.`,
      label: 'Order received',
      title: `Thank you, ${customer.name.split(' ')[0]}! Your order is placed.`,
      paragraphs: [
        `We have received your order for the ${pkg.name} solar system. To confirm it, please pay the advance and submit a clear payment screenshot.`,
      ],
      rows: [
        ['Order ID', order.orderId],
        ['Package', `${pkg.name} (${pkg.capacityKw} kW)`],
        ['Total price', formatPKR(order.totalAmount)],
        [`Advance (${order.advancePercent}%)`, formatPKR(order.advanceAmount)],
        ['Installation address', [order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', ')],
        ['Preferred date', formatDate(order.preferredDate)],
      ],
      highlight: paymentAccountsText(paymentAccounts),
      cta: { text: 'Submit advance payment', url: payUrl },
      footerLines: ['The price is preliminary and subject to site inspection.'],
    },
  });
}

// Address parts joined with commas.
const fullAddress = (a = {}) => [a.line1, a.area, a.city].filter(Boolean).join(', ');
// Weekday, date and time in Pakistan time.
const formatDateTime = (d) =>
  d
    ? new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })
    : '—';

// Payment verified -> customer, with a digital receipt
export async function notifyPaymentVerified({ order, customer, pkg, progress, payment = order.payment }) {
  const paidAmount = payment?.amount ?? order.advanceAmount;
  const received = progress?.received ?? order.payment?.receivedAmount ?? paidAmount;
  const advanceRemaining = progress?.remaining ?? Math.max(0, order.advanceAmount - received);
  const totalRemaining = progress?.totalRemaining ?? Math.max(0, order.totalAmount - received);
  const advanceComplete = progress?.complete ?? advanceRemaining === 0;
  const paidInFull = progress?.paidInFull ?? totalRemaining === 0;
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: paidInFull ? 'order_paid_in_full' : advanceComplete ? 'payment_verified' : 'payment_partially_verified',
    subject: paidInFull
      ? `Order ${order.orderId} paid in full`
      : advanceComplete
        ? `Payment approved — ${formatPKR(totalRemaining)} remains for ${order.orderId}`
        : `Payment approved — ${formatPKR(advanceRemaining)} advance remains for ${order.orderId}`,
    payload: { orderId: order.orderId, receiptNo: order.payment.receiptNo, received, advanceRemaining, totalRemaining },
    content: {
      preheader: `Your payment of ${formatPKR(paidAmount)} for ${order.orderId} is verified.`,
      label: 'Payment receipt',
      title: paidInFull ? 'Your order is paid in full' : advanceComplete ? 'Your payment was approved' : 'Your partial payment was approved',
      paragraphs: [
        paidInFull
          ? `Thank you, ${customer.name.split(' ')[0]}! Your full order payment is complete and your wallet balance for this order is now zero.`
          : advanceComplete
            ? `Thank you, ${customer.name.split(' ')[0]}! We approved this payment. Your advance is complete, so the order can proceed. You may pay the remaining ${formatPKR(totalRemaining)} from your wallet.`
            : `Thank you, ${customer.name.split(' ')[0]}! We approved this payment. Pay ${formatPKR(advanceRemaining)} more to complete the advance and proceed with your order.`,
      ],
      rows: [
        ...(order.payment.receiptNo ? [['Receipt no.', order.payment.receiptNo]] : []),
        ['Order ID', order.orderId],
        ['Package', `${pkg.name} (${pkg.capacityKw} kW)`],
        ['This payment', formatPKR(paidAmount)],
        ['Already received (total)', formatPKR(received)],
        ['Advance remaining', formatPKR(advanceRemaining)],
        ['Total order balance', formatPKR(totalRemaining)],
        ['Verified on', formatDate(order.payment.verifiedAt)],
        ['Order total', formatPKR(order.totalAmount)],
      ],
      cta: { text: paidInFull ? 'Track your order' : 'Open wallet', url: `${clientUrl()}${paidInFull ? `/customer/orders/${order.orderId}` : '/customer/wallet'}` },
      footerLines: [advanceComplete ? 'Keep this email as part of your payment record.' : 'Your order will proceed after the required advance is complete.'],
    },
  });
}

// Payment rejected -> customer, with the reason and a link to submit again
export async function notifyPaymentRejected({ order, customer, pkg }) {
  const received = Number(order.payment?.receivedAmount) || 0;
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'payment_rejected',
    subject: `Action needed: payment proof for ${order.orderId} was not accepted`,
    payload: { orderId: order.orderId },
    content: {
      preheader: `We could not verify your payment proof for ${order.orderId}.`,
      label: 'Action needed',
      title: 'We could not verify your payment',
      paragraphs: [
        `We checked the payment proof you submitted for order ${order.orderId} (${pkg.name}) but could not accept it. Please check the reason below and submit a clear screenshot again.`,
      ],
      rows: [
        ['Order ID', order.orderId],
        ['Already received', formatPKR(received)],
        ['Advance remaining', formatPKR(Math.max(0, order.advanceAmount - received))],
        ['Total order balance', formatPKR(Math.max(0, order.totalAmount - received))],
      ],
      highlight: `Reason: ${order.payment.rejectReason}`,
      cta: { text: 'Submit payment again', url: `${clientUrl()}/customer/orders/${order.orderId}/payment` },
    },
  });
}

// Installation scheduled -> customer
export async function notifyInstallationScheduled({ order, customer, pkg, technician, appointment }) {
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'installation_scheduled',
    subject: `Installation scheduled for ${formatDateTime(appointment.scheduledAt)} — ${order.orderId}`,
    payload: { orderId: order.orderId, appointmentId: appointment._id },
    content: {
      preheader: `Your ${pkg.name} installation is scheduled.`,
      label: 'Installation scheduled',
      title: 'Your installation date is confirmed',
      paragraphs: [`Good news, ${customer.name.split(' ')[0]}! Your solar installation is scheduled. Our technician will contact you before arriving.`],
      rows: [
        ['Order ID', order.orderId],
        ['Package', `${pkg.name} (${pkg.capacityKw} kW)`],
        ['Date & time', formatDateTime(appointment.scheduledAt)],
        ['Expected duration', `About ${appointment.durationHours} hours`],
        ['Technician', `${technician.name}${technician.phone ? ` · +${technician.phone}` : ''}`],
        ['Address', fullAddress(order.address)],
      ],
      highlight: 'Please make sure someone is home and the roof is accessible on the day.',
      cta: { text: 'View your order', url: `${clientUrl()}/customer/orders/${order.orderId}` },
    },
  });
}

// New job assigned -> technician
export async function notifyTechnicianAssigned({ order, customer, pkg, technician, appointment, reservedItems = [] }) {
  return sendTemplated({
    to: technician.email,
    toName: technician.name,
    userId: technician._id,
    type: 'technician_assigned',
    subject: `New installation: ${order.orderId} on ${formatDateTime(appointment.scheduledAt)}`,
    payload: { orderId: order.orderId, appointmentId: appointment._id },
    content: {
      preheader: `${pkg.name} installation at ${fullAddress(order.address)}.`,
      label: 'New job assigned',
      title: `New installation job, ${technician.name.split(' ')[0]}`,
      paragraphs: ['You have been assigned a new installation. Please check the details and equipment before the visit.'],
      rows: [
        ['Order ID', order.orderId],
        ['Date & time', formatDateTime(appointment.scheduledAt)],
        ['Customer', `${customer.name}${customer.phone ? ` · +${customer.phone}` : ''}`],
        ['Address', fullAddress(order.address)],
        ['System', `${pkg.name} (${pkg.capacityKw} kW)`],
        ...(order.customerNotes ? [['Customer notes', order.customerNotes]] : []),
      ],
      highlight: reservedItems.length
        ? `Equipment reserved: ${reservedItems.map((i) => `${i.quantity} × ${i.name}`).join('; ')}`
        : undefined,
      cta: appointment.location?.mapUrl ? { text: 'Open location in Maps', url: appointment.location.mapUrl } : undefined,
    },
  });
}

// Payment proof submitted -> customer + admin
export async function notifyPaymentProofReceived({ order, customer, pkg, notifyCustomer = true, notifyAdmin = true, payment = order.payment }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  const alreadyReceived = Number(order.payment?.receivedAmount) || 0;
  const rows = [
    ['Order ID', order.orderId],
    ['Package', `${pkg.name} (${pkg.capacityKw} kW)`],
    ['Advance expected', formatPKR(order.advanceAmount)],
    ['Already received', formatPKR(alreadyReceived)],
    ['Total order balance', formatPKR(Math.max(0, order.totalAmount - alreadyReceived))],
    ['Amount submitted', formatPKR(payment?.amount ?? order.advanceAmount)],
    ['Submitted', formatDate(payment?.submittedAt)],
  ];

  const tasks = [];
  if (notifyCustomer) tasks.push(sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'payment_proof_received',
    subject: `Payment proof received for ${order.orderId}`,
    payload: { orderId: order.orderId },
    content: {
      preheader: `We received your advance payment proof for ${order.orderId}.`,
      label: 'Payment received',
      title: 'We received your payment proof',
      paragraphs: [
        notifyAdmin
          ? 'Thank you! Our team will verify your advance payment shortly. You will get another message as soon as it is verified, and then we will schedule your installation.'
          : `We could not find a matching Meezan credit email yet. Return to your order after ${PAYMENT_RETRY_COOLDOWN_SECONDS} seconds and use Retry verification. You can request up to ${PAYMENT_EMAIL_ATTEMPTS} checks before the payment is sent to our team for manual approval.`,
      ],
      rows,
      cta: { text: 'Track your order', url: `${clientUrl()}/customer/orders/${order.orderId}` },
    },
  }));

  if (notifyAdmin) tasks.push(sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'payment_proof_admin',
    subject: `Verify payment: ${order.orderId} — ${formatPKR(payment?.amount ?? order.advanceAmount)}`,
    payload: { orderId: order.orderId },
    content: {
      preheader: `${customer.name} submitted a payment proof for ${order.orderId}.`,
      label: 'Action needed',
      title: 'New payment proof to verify',
      paragraphs: [`${customer.name} has submitted a payment proof. Please check the amount and screenshot, then approve or reject it.`],
      rows: [['Customer', `${customer.name} · ${customer.phone || ''} · ${customer.email}`], ...rows],
      highlight: payment?.proofUrl ? `Screenshot: ${payment.proofUrl}` : undefined,
      cta: { text: 'Open payment verification', url: `${clientUrl()}/admin/payments` },
    },
  }));

  return Promise.all(tasks);
}

// Installation completed -> customer: digital installation receipt (order, equipment, date,
// payment record, warranty, the technician's photos) + admin: completion alert with the same photos.
// The rating request is sent later by n8n (CLAUDE.md 8a).
export async function notifyInstallationCompleted({ order, customer, technician, warranty, photos = [], workNotes = '' }) {
  const system = order.system?.name || order.package?.name;
  const advancePaid = order.payment?.receivedAmount ?? (['verified', 'fully_paid'].includes(order.payment?.status) ? (order.payment.amount ?? order.advanceAmount) : 0);
  const balance = order.totalAmount - advancePaid;
  const warrantyLines = (warranty?.equipment || []).map(
    (e) => [`Warranty: ${e.item}`, `${e.warrantyYears} year${e.warrantyYears === 1 ? '' : 's'} (until ${formatDate(e.endDate)})`],
  );
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);

  const toAdmin = sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'installation_completed_admin',
    subject: `Installation completed: ${order.orderId} by ${technician.name}`,
    payload: { orderId: order.orderId, receiptNo: order.installation.receiptNo },
    content: {
      preheader: `${technician.name} completed the ${system} installation for ${customer.name}.`,
      label: 'Job completed',
      title: 'Installation completed',
      paragraphs: [`${technician.name} has marked the installation for ${customer.name} as complete. The warranty is active and the receipt was emailed to the customer.`],
      rows: [
        ['Order ID', order.orderId],
        ['Customer', `${customer.name}${customer.phone ? ` · +${customer.phone}` : ''}`],
        ['System', system],
        ['Address', fullAddress(order.address)],
        ['Completed on', formatDate(order.installation.completedAt)],
        ['Technician', technician.name],
        ['Receipt no.', order.installation.receiptNo],
        ['Balance due', formatPKR(balance)],
      ],
      highlight: workNotes ? `Technician notes: ${workNotes}` : undefined,
      photos,
      photosTitle: 'Installation photos',
      cta: { text: 'Open the order', url: `${clientUrl()}/admin/orders/${order.orderId}` },
    },
  });

  const toCustomer = sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'installation_completed',
    subject: `Installation complete — receipt ${order.installation.receiptNo} for ${order.orderId}`,
    payload: { orderId: order.orderId, receiptNo: order.installation.receiptNo, warrantyId: warranty?._id },
    content: {
      preheader: `Your ${system} is installed and your warranty is active.`,
      label: 'Installation receipt',
      title: 'Your solar system is installed',
      paragraphs: [
        `Congratulations, ${customer.name.split(' ')[0]}! ${technician.name} has completed your installation and your warranty is now active. Keep this email as your installation receipt.`,
      ],
      rows: [
        ['Receipt no.', order.installation.receiptNo],
        ['Order ID', order.orderId],
        ['System', system],
        ['Equipment', (warranty?.equipment || []).map((e) => `${e.item}: ${e.model}`).join('; ')],
        ['Installation date', formatDate(order.installation.completedAt)],
        ['Installed by', technician.name],
        ['Address', fullAddress(order.address)],
        ['Total price', formatPKR(order.totalAmount)],
        ['Advance paid', advancePaid ? `${formatPKR(advancePaid)} (receipt ${order.payment.receiptNo}, ${formatDate(order.payment.verifiedAt)})` : 'Not recorded'],
        ['Balance due', formatPKR(balance)],
        ...warrantyLines,
      ],
      photos,
      photosTitle: 'Photos of your installation',
      cta: { text: 'View your warranty', url: `${clientUrl()}/customer/warranty` },
      footerLines: ['Your warranty details are also in your SolarCare account.'],
    },
  });

  return Promise.all([toCustomer, toAdmin]);
}

// Service visit completed -> admin: what the technician found and did, with the visit photos.
// (The customer gets the "ticket resolved" email, which carries the same photos.)
export async function notifyServiceVisitCompleted({ ticket, customer, technician, workDone, photos = [], categoryLabel, completedAt }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  const reference = ticket?.ticketId || 'Service visit';
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'service_visit_completed_admin',
    subject: `Service visit completed: ${reference} by ${technician.name}`,
    payload: { ticketId: ticket?.ticketId },
    content: {
      preheader: `${technician.name} completed the service visit for ${customer?.name || 'the customer'}.`,
      label: 'Job completed',
      title: 'Service visit completed',
      paragraphs: [`${technician.name} has completed the service visit${ticket ? ` for complaint ${ticket.ticketId}` : ''}.`],
      rows: [
        ...(ticket ? [['Ticket', ticket.ticketId]] : []),
        ['Customer', `${customer?.name || '—'}${customer?.phone ? ` · +${customer.phone}` : ''}`],
        ...(categoryLabel ? [['Problem', categoryLabel]] : []),
        ['Completed on', formatDate(completedAt)],
        ['Technician', technician.name],
      ],
      highlight: workDone ? `What the technician did: ${workDone}` : undefined,
      photos,
      photosTitle: 'Service visit photos',
      cta: ticket ? { text: 'Open the ticket', url: `${clientUrl()}/admin/tickets/${ticket.ticketId}` } : undefined,
    },
  });
}

// ---------- Tickets ----------

// Ticket created -> customer (confirmation, safety advice if needed) + admin (alert)
export async function notifyTicketCreated({ ticket, customer, order, categoryLabel }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  const ticketUrl = `${clientUrl()}/customer/tickets/${ticket.ticketId}`;
  const safety = ticket.safetyRelated
    ? 'SAFETY: switch off the solar isolator and the solar breaker if you can reach them safely, do not touch the system, and keep people away. If there is smoke or fire, leave the area and call Rescue 1122.'
    : undefined;
  const rows = [
    ['Ticket', ticket.ticketId],
    ['Order', order?.orderId || 'Not a SolarCare installation'],
    ['Category', categoryLabel],
    ['Priority', ticket.priority === 'high' ? 'High' : 'Normal'],
    ['Warranty', ticket.warranty?.note || '—'],
  ];

  const toCustomer = sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'ticket_created',
    subject: `${ticket.safetyRelated ? 'Safety: ' : ''}We received your complaint ${ticket.ticketId}`,
    payload: { ticketId: ticket.ticketId },
    content: {
      preheader: `Your complaint ${ticket.ticketId} is with our support team.`,
      label: 'Support ticket',
      title: ticket.safetyRelated ? 'Please keep safe — a technician will visit' : 'We received your complaint',
      paragraphs: [
        `Thank you, ${customer.name.split(' ')[0]}. Your complaint is with our support team and you can follow it in your account.`,
        ticket.safetyRelated ? 'Because this may be a safety risk, we will arrange a technician visit as a priority.' : 'We will review it and reply soon.',
      ],
      rows,
      highlight: safety,
      cta: { text: 'View your ticket', url: ticketUrl },
    },
  });

  const toAdmin = sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'ticket_created_admin',
    subject: `${ticket.safetyRelated ? '[SAFETY] ' : ''}New ticket ${ticket.ticketId}: ${categoryLabel} — ${customer.name}`,
    payload: { ticketId: ticket.ticketId },
    content: {
      preheader: ticket.aiSummary || ticket.description.slice(0, 120),
      label: ticket.safetyRelated ? 'Safety ticket' : 'New ticket',
      title: `${ticket.ticketId} from ${customer.name}`,
      paragraphs: [ticket.description],
      rows: [
        ...rows,
        ['Customer', `${customer.name}${customer.phone ? ` · +${customer.phone}` : ''}`],
        ['AI summary', ticket.aiSummary || '—'],
        ['Classified by', ticket.classifiedBy === 'gemini' ? 'Gemini' : 'Keyword rule (Gemini unavailable)'],
        ...(ticket.safetyReason ? [['Safety reason', ticket.safetyReason]] : []),
        ...(ticket.escalationReason ? [['AI escalation reason', ticket.escalationReason]] : []),
        ...(ticket.attemptedSteps?.length ? [['Steps already tried', ticket.attemptedSteps.join('; ')]] : []),
      ],
      highlight: ticket.safetyRelated ? 'Safety-related: schedule a technician visit as soon as possible.' : undefined,
      cta: { text: 'Open the ticket', url: `${clientUrl()}/admin/tickets/${ticket.ticketId}` },
    },
  });

  return Promise.all([toCustomer, toAdmin]);
}

// Service visit booked or moved -> customer (confirm or ask for another time in the portal) +
// technician, and the admin when the visit was booked automatically (safety / bot escalation).
// confirmed = the customer chose this time on WhatsApp, so the email does not ask to confirm it.
export async function notifyVisitScheduled({ ticket, customer, order, technician, appointment, categoryLabel, auto = false, moved = false, confirmed = false }) {
  const when = formatDateTime(appointment.scheduledAt);
  const address = appointment.location?.address || fullAddress(order?.address);
  const ticketUrl = `${clientUrl()}/customer/tickets/${ticket.ticketId}`;
  const toCustomer = sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: moved ? 'visit_moved' : 'visit_scheduled',
    subject: `${moved ? 'New time for your' : 'Technician'} visit on ${when} — ${ticket.ticketId}`,
    payload: { ticketId: ticket.ticketId, appointmentId: appointment._id, auto, moved },
    content: {
      preheader: `${technician.name} will visit for ${ticket.ticketId}.${confirmed ? '' : ' Please confirm the time.'}`,
      label: 'Service visit',
      title: moved ? 'Your technician visit has a new time' : 'Your technician visit is booked',
      paragraphs: [
        auto
          ? `Because your complaint may be a safety risk, we booked the earliest technician visit for you. ${technician.name} will contact you before arriving.`
          : `${technician.name} will visit to look at your complaint. The technician will contact you before arriving.`,
        confirmed
          ? 'You chose this time on WhatsApp. If it no longer suits you, open your ticket or reply to us on WhatsApp.'
          : 'Please open your ticket to confirm this time, or ask for another time that suits you better.',
      ],
      rows: [
        ['Ticket', ticket.ticketId],
        ['Problem', categoryLabel],
        ['Date & time', when],
        ['Technician', `${technician.name}${technician.phone ? ` · +${technician.phone}` : ''}`],
        ['Address', address],
        ['Warranty', ticket.warranty?.note || '—'],
      ],
      highlight: ticket.safetyRelated ? 'Until the visit, keep the solar system switched off and do not touch it.' : undefined,
      cta: { text: confirmed ? 'View your ticket' : 'Confirm or change the time', url: ticketUrl },
    },
  });

  const toTechnician = sendTemplated({
    to: technician.email,
    toName: technician.name,
    userId: technician._id,
    type: 'visit_assigned',
    subject: `${ticket.safetyRelated ? '[SAFETY] ' : ''}Service visit ${ticket.ticketId} on ${when}`,
    payload: { ticketId: ticket.ticketId, appointmentId: appointment._id },
    content: {
      preheader: `${categoryLabel} at ${address}.`,
      label: moved ? 'Service visit moved' : 'New service visit',
      title: `Service visit for ${customer.name}`,
      paragraphs: [ticket.aiSummary || ticket.description],
      rows: [
        ['Ticket', ticket.ticketId],
        ['Order', order?.orderId || 'Not a SolarCare installation'],
        ['Problem', categoryLabel],
        ['Date & time', when],
        ['Customer', `${customer.name}${customer.phone ? ` · +${customer.phone}` : ''}`],
        ['Address', address],
        ['Warranty', ticket.warranty?.note || '—'],
      ],
      highlight: ticket.safetyRelated ? `Safety-related: ${ticket.safetyReason || 'treat the system as live and unsafe.'}` : undefined,
      cta: appointment.location?.mapUrl ? { text: 'Open location in Maps', url: appointment.location.mapUrl } : undefined,
    },
  });

  const emails = [toCustomer, toTechnician];
  if (auto) {
    const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
    emails.push(
      sendTemplated({
        to: adminNotificationEmail,
        toName: 'SolarCare Admin',
        type: 'visit_auto_booked_admin',
        subject: `[SAFETY] Visit booked automatically: ${ticket.ticketId} with ${technician.name} on ${when}`,
        payload: { ticketId: ticket.ticketId, appointmentId: appointment._id },
        content: {
          preheader: `The scheduling engine booked ${technician.name} for ${ticket.ticketId}.`,
          label: 'Automatic booking',
          title: `Visit booked for ${ticket.ticketId}`,
          paragraphs: [
            `The scheduling engine booked the best technician at the earliest free slot for this ${ticket.source === 'web' ? 'safety ticket' : 'escalation'}. You can change it on the ticket page.`,
          ],
          rows: [
            ['Ticket', ticket.ticketId],
            ['Customer', `${customer.name}${customer.phone ? ` · +${customer.phone}` : ''}`],
            ['Problem', categoryLabel],
            ['Technician', technician.name],
            ['Date & time', when],
            ['Reason', ticket.safetyReason || ticket.escalationReason || '—'],
            ...(appointment.notes ? [['Booking note', appointment.notes]] : []),
          ],
          cta: { text: 'Open the ticket', url: `${clientUrl()}/admin/tickets/${ticket.ticketId}` },
        },
      }),
    );
  }
  return Promise.all(emails);
}

// Customer asked for another visit time -> admin
export async function notifyVisitChangeRequested({ ticket, customer, scheduledAt, note }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'visit_change_requested_admin',
    subject: `Customer asks for another visit time: ${ticket.ticketId}`,
    payload: { ticketId: ticket.ticketId },
    content: {
      preheader: `${customer.name} cannot make ${formatDateTime(scheduledAt)}.`,
      label: 'Visit change request',
      title: `${customer.name} asks for another time`,
      paragraphs: ['Please move the visit on the ticket page; the customer and technician are emailed the new time.'],
      rows: [
        ['Ticket', ticket.ticketId],
        ['Booked time', formatDateTime(scheduledAt)],
        ['Customer note', note],
      ],
      cta: { text: 'Open the ticket', url: `${clientUrl()}/admin/tickets/${ticket.ticketId}` },
    },
  });
}

// Ticket resolved -> customer, with the technician's visit photos when a visit resolved it
// (the rating request is sent later by n8n, see CLAUDE.md 8a)
export async function notifyTicketResolved({ ticket, customer, resolution, categoryLabel, photos = [] }) {
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'ticket_resolved',
    subject: `Resolved: your complaint ${ticket.ticketId}`,
    payload: { ticketId: ticket.ticketId },
    content: {
      preheader: `Your complaint ${ticket.ticketId} has been resolved.`,
      label: 'Ticket resolved',
      title: 'Your complaint is resolved',
      paragraphs: [`Good news, ${customer.name.split(' ')[0]}! We have resolved your complaint. If the problem comes back, reply in your account and we will reopen it.`],
      rows: [
        ['Ticket', ticket.ticketId],
        ['Problem', categoryLabel],
        ['Resolved on', formatDate(ticket.resolvedAt)],
        ['What we did', resolution || '—'],
      ],
      photos,
      photosTitle: 'Photos from the technician\'s visit',
      cta: { text: 'View your ticket', url: `${clientUrl()}/customer/tickets/${ticket.ticketId}` },
    },
  });
}

// ---------- Follow-ups sent by n8n (POST /api/internal/email/send) ----------

// Where the customer follows a job: the ticket for a visit, the order for an installation.
const customerJobUrl = (job) =>
  job.ticket?.ticketId ? `${clientUrl()}/customer/tickets/${job.ticket.ticketId}` : `${clientUrl()}/customer/orders/${job.order?.orderId || ''}`;

// Appointment reminder (about 24 hours before) -> customer. `job` is a populated Appointment.
export async function notifyAppointmentReminder({ job, jobName }) {
  const { customer, technician } = job;
  const isVisit = job.type === 'service';
  const when = formatDateTime(job.scheduledAt);
  const reference = job.ticket?.ticketId || job.order?.orderId || '—';
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'appointment_reminder',
    subject: `Reminder: your ${isVisit ? 'technician visit' : 'installation'} on ${when} — ${reference}`,
    payload: { appointmentId: job._id, reference },
    content: {
      preheader: `${technician.name} will come on ${when}.`,
      label: 'Appointment reminder',
      title: isVisit ? 'Your technician visit is coming up' : 'Your installation is coming up',
      paragraphs: [
        `Hi ${customer.name.split(' ')[0]}, this is a friendly reminder of your ${isVisit ? 'technician visit' : 'solar installation'}. The technician will message you shortly before arriving.`,
      ],
      rows: [
        [isVisit ? 'Ticket' : 'Order ID', reference],
        [isVisit ? 'Problem' : 'System', jobName],
        ['Date & time', when],
        ['Expected duration', `About ${job.durationHours} hours`],
        ['Technician', `${technician.name}${technician.phone ? ` · +${technician.phone}` : ''}`],
        ['Address', job.location?.address || '—'],
      ],
      highlight: isVisit
        ? job.ticket?.safetyRelated
          ? 'Until the visit, keep the solar system switched off and do not touch it.'
          : 'Please make sure someone is home to show the technician the problem.'
        : 'Please make sure someone is home and the roof is accessible on the day.',
      cta: { text: isVisit ? 'View your ticket' : 'View your order', url: customerJobUrl(job) },
    },
  });
}

// Rating request after a completed installation or visit -> customer. `job` is a populated Appointment.
export async function notifyRatingRequest({ job, jobName }) {
  const { customer, technician } = job;
  const isVisit = job.type === 'service';
  return sendTemplated({
    to: customer.email,
    toName: customer.name,
    userId: customer._id,
    type: 'rating_request',
    subject: `How did ${technician.name.split(' ')[0]} do? Rate your ${isVisit ? 'service visit' : 'installation'}`,
    payload: { appointmentId: job._id },
    content: {
      preheader: 'It takes less than a minute and helps our technicians improve.',
      label: 'Rate our service',
      title: 'How did we do?',
      paragraphs: [
        `Hi ${customer.name.split(' ')[0]}, thank you for choosing SolarCare. Please rate ${technician.name}'s work with 1 to 5 stars and a few words.`,
        'Your stars are published exactly as you give them.',
      ],
      rows: [
        ['Job', `${isVisit ? 'Service visit' : 'Installation'} · ${job.ticket?.ticketId || job.order?.orderId || '—'}`],
        [isVisit ? 'Problem' : 'System', jobName],
        ['Technician', technician.name],
        ['Completed on', formatDate(job.completedAt)],
      ],
      cta: { text: 'Rate the service', url: `${clientUrl()}/customer/reviews?job=${job._id}` },
    },
  });
}

// A 1 or 2 star rating (given on the website or on WhatsApp) -> admin, so someone calls the customer.
export async function notifyLowRating({ review, customer, technician, jobName }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  const stars = `${review.stars} out of 5`;
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'low_rating_alert',
    subject: `Low rating: ${stars} stars from ${customer?.name || 'a customer'}`,
    payload: { reviewId: review._id, stars: review.stars },
    content: {
      preheader: `${customer?.name || 'A customer'} rated ${technician?.name || 'a technician'} ${stars}.`,
      label: 'Low rating',
      title: `A customer gave ${stars} stars`,
      paragraphs: ['Please contact the customer, find out what went wrong and put it right.'],
      rows: [
        ['Customer', `${customer?.name || '—'}${customer?.phone ? ` · +${customer.phone}` : ''}`],
        ['Job', jobName],
        ['Technician', technician?.name || '—'],
        ['Rating', `${stars} stars`],
        ['Rated on', review.source === 'whatsapp' ? 'WhatsApp' : 'Website'],
      ],
      highlight: review.text ? `The customer wrote: "${review.text}"` : 'The customer gave stars only (no comment yet).',
      cta: { text: 'Open reviews', url: `${clientUrl()}/admin/reviews` },
    },
  });
}

// ---------- Admin alerts sent by n8n (POST /api/internal/email/send) ----------

// Overdue tickets and visits -> admin, one row per item with a link to it.
export async function notifyOverdueAlert({ tickets = [], visits = [] }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  const total = tickets.length + visits.length;
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'overdue_alert',
    subject: `Overdue: ${[tickets.length && `${tickets.length} ticket${tickets.length > 1 ? 's' : ''}`, visits.length && `${visits.length} visit${visits.length > 1 ? 's' : ''}`].filter(Boolean).join(' and ')} need attention`,
    payload: { tickets: tickets.map((t) => t.ticketId), visits: visits.map((v) => v.reference) },
    content: {
      preheader: `${total} overdue item${total > 1 ? 's' : ''} at SolarCare.`,
      label: 'Overdue alert',
      title: `${total} item${total > 1 ? 's are' : ' is'} overdue`,
      paragraphs: [
        'These tickets are still waiting for the support team, or these visits are past their time and not completed. Each item is alerted at most once every 12 hours.',
      ],
      rows: [
        ...tickets.map((t) => [
          `Ticket ${t.ticketId}${t.safetyRelated ? ' · SAFETY' : ''}`,
          `${t.customer?.name || '—'} · ${t.category} · waiting ${t.hoursOpen} h`,
          t.adminLink,
        ]),
        ...visits.map((v) => [
          `${v.type} ${v.reference}${v.safetyRelated ? ' · SAFETY' : ''}`,
          `${v.customer.name} · ${v.technician.name} · ${v.hoursOverdue} h overdue (${v.overdueReason})`,
          v.adminLink,
        ]),
      ],
      highlight: [...tickets, ...visits].some((i) => i.safetyRelated) ? 'Safety-related items are marked SAFETY: please handle them first.' : undefined,
      cta: { text: 'Open overdue tickets', url: `${clientUrl()}/admin/tickets?overdue=1` },
    },
  });
}

// Pending ticket follow-up -> customer: confirm the visit time, or is the resolved problem still fixed?
export async function notifyTicketFollowUp({ followUp }) {
  const f = followUp;
  const first = f.customer.name.split(' ')[0];
  const confirmVisit = f.kind === 'confirm_visit';
  return sendTemplated({
    to: f.customer.email,
    toName: f.customer.name,
    type: 'ticket_followup',
    subject: confirmVisit ? `Please confirm your technician visit — ${f.ticketId}` : `Is everything working well? — ${f.ticketId}`,
    payload: { ticketId: f.ticketId, kind: f.kind, followUpNumber: f.followUpNumber },
    content: confirmVisit
      ? {
          preheader: `Your visit on ${f.visit?.dateText} at ${f.visit?.time} is waiting for your confirmation.`,
          label: 'Friendly reminder',
          title: 'Please confirm your visit time',
          paragraphs: [`Hi ${first}, a technician visit is booked for your complaint, but we have not heard back from you yet. Please confirm the time, or ask for another time that suits you better.`],
          rows: [
            ['Ticket', f.ticketId],
            ['Problem', f.category],
            ['Date & time', `${f.visit?.dateText} at ${f.visit?.time}`],
            ['Technician', f.visit?.technician || '—'],
          ],
          cta: { text: 'Confirm or change the time', url: f.customerLink },
        }
      : {
          preheader: `We resolved ${f.ticketId}. Is the problem still fixed?`,
          label: 'Checking in',
          title: 'Is everything working well?',
          paragraphs: [
            `Hi ${first}, we resolved your complaint on ${f.resolvedText}. We hope your solar system is working well again.`,
            'If the problem is back, just reply on your ticket and we will look at it again. If all is well, no action is needed.',
          ],
          rows: [
            ['Ticket', f.ticketId],
            ['Problem', f.category],
            ['Resolved on', f.resolvedText],
          ],
          cta: { text: 'Open your ticket', url: f.customerLink },
        },
  });
}

// Stale tickets (no update for 24 hours) -> admin nudge, one row per ticket with a link.
export async function notifyStaleTicketsNudge({ tickets = [] }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'ticket_nudge',
    subject: `${tickets.length} ticket${tickets.length > 1 ? 's have' : ' has'} had no update for 24 hours`,
    payload: { tickets: tickets.map((t) => t.ticketId) },
    content: {
      preheader: 'Customers are waiting for an update.',
      label: 'Ticket nudge',
      title: 'Tickets waiting for an update',
      paragraphs: ['These tickets are open or in review and nobody has updated them for at least 24 hours. A short reply to the customer helps.'],
      rows: tickets.map((t) => [
        `${t.ticketId}${t.safetyRelated ? ' · SAFETY' : ''}`,
        `${t.customer?.name || '—'} · ${t.category} · ${t.status.replace('_', ' ')} · no update for ${t.hoursSinceUpdate} h`,
        t.adminLink,
      ]),
      cta: { text: 'Open tickets', url: `${clientUrl()}/admin/tickets` },
    },
  });
}

// Warranty expiry (30 / 7 days before a part's warranty ends) -> customer.
export async function notifyWarrantyExpiry({ reminder }) {
  const r = reminder;
  const first = r.customer.name.split(' ')[0];
  const when = r.window === 7 ? 'within a week' : 'in about a month';
  return sendTemplated({
    to: r.customer.email,
    toName: r.customer.name,
    userId: r.customer._id,
    type: 'warranty_expiry',
    subject: `Your SolarCare warranty ends ${when} — ${r.orderId}`,
    payload: { warrantyId: r.warrantyId, window: r.window },
    content: {
      preheader: `${r.parts.map((p) => p.item).join(', ')}: warranty ends ${when}.`,
      label: 'Warranty reminder',
      title: `Your warranty ends ${when}`,
      paragraphs: [
        `Hi ${first}, part of the warranty on your solar system (installed on ${r.installedOn}) ends ${when}.`,
        'If you have noticed any problem, please report it before the end date so it is still covered.',
      ],
      rows: [['Order', r.orderId], ...r.parts.map((p) => [p.item, `Warranty ends ${p.endDate}${p.model ? ` · ${p.model}` : ''}`])],
      cta: { text: 'View your warranty', url: r.link },
    },
  });
}

// Preventive maintenance (every 6 months after installation) -> customer, with a link to book a visit.
export async function notifyMaintenanceReminder({ reminder }) {
  const r = reminder;
  const first = r.customer.name.split(' ')[0];
  return sendTemplated({
    to: r.customer.email,
    toName: r.customer.name,
    userId: r.customer._id,
    type: 'maintenance_reminder',
    subject: `Time for your solar system check-up — ${r.orderId}`,
    payload: { warrantyId: r.warrantyId, number: r.number },
    content: {
      preheader: 'Panel cleaning and a system check keep your output high.',
      label: 'Preventive maintenance',
      title: 'Time for a check-up',
      paragraphs: [
        `Hi ${first}, it has been ${r.monthsSinceInstallation} months since your solar system was installed (${r.installedOn}).`,
        'Dust and dirt on the panels lower your output. We recommend a panel cleaning and a full system check (inverter, wiring and connections) every 6 months.',
      ],
      rows: [
        ['Order', r.orderId],
        ['Installed on', r.installedOn],
        ['Recommended', 'Panel cleaning + system check'],
      ],
      highlight: 'Please do not climb on the roof or open the inverter yourself: our technicians do this safely.',
      cta: { text: 'Book a maintenance visit', url: r.link },
    },
  });
}

// Low-stock items -> admin (one row per item: available vs alert level).
export async function notifyLowStockAlert({ items = [], totalLow }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'low_stock_alert',
    subject: `Low stock: ${items.length} item${items.length > 1 ? 's' : ''} at or below the alert level`,
    payload: { skus: items.map((i) => i.sku) },
    content: {
      preheader: items.map((i) => i.name).slice(0, 3).join(', '),
      label: 'Low-stock alert',
      title: 'Time to restock',
      paragraphs: [
        'These items are at or below their low-stock level (available = on hand minus reserved for scheduled installations).',
        ...(totalLow > items.length ? [`${totalLow} items are low in total; the others were alerted recently and have not changed.`] : []),
      ],
      rows: items.map((i) => [
        `${i.name} (${i.sku})`,
        `${i.available} ${i.unit} available · alert at ${i.lowStockThreshold} · reorder ${i.reorderQuantity} ${i.unit}${i.supplier ? ` from ${i.supplier.name}` : ' · no supplier assigned'} · ${i.quantity} on hand, ${i.reserved} reserved`,
      ]),
      highlight: items.some((i) => i.available <= 0) ? 'Items with 0 or less available can block new installations.' : undefined,
      cta: { text: 'Review inventory', url: `${clientUrl()}/admin/inventory?low=1` },
    },
  });
}

// Admin daily summary (sent by n8n at 21:00 PKT).
export async function notifyDailySummary({ summary: s }) {
  const { adminNotificationEmail } = await Setting.getMany(['adminNotificationEmail']);
  return sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'daily_summary',
    subject: `SolarCare daily summary — ${s.dateText}`,
    payload: { date: s.date },
    content: {
      preheader: `${s.orders.count} orders, ${formatPKR(s.revenue.amount)} verified, ${s.tickets.new} new tickets.`,
      label: 'Daily summary',
      title: `Your day at SolarCare — ${s.dateText}`,
      paragraphs: ['Here is what happened today and what still needs attention.'],
      rows: [
        ['Orders today', `${s.orders.count} · ${formatPKR(s.orders.value)} total value`],
        ['Revenue (advances verified)', `${formatPKR(s.revenue.amount)} from ${s.revenue.paymentsVerified} payment${s.revenue.paymentsVerified === 1 ? '' : 's'}`],
        ['Payments pending', `${s.payments.pending} submitted · ${s.payments.needReview} need your review`],
        ['Installations completed', String(s.jobs.installationsCompleted)],
        ['Service visits done', String(s.jobs.visitsDone)],
        ['Tickets', `${s.tickets.new} new today · ${s.tickets.open} open`],
        ['Open safety tickets', s.tickets.safetyOpen.length ? s.tickets.safetyOpen.map((t) => t.ticketId).join(', ') : 'None'],
        ['Overdue', `${s.overdue.tickets} ticket${s.overdue.tickets === 1 ? '' : 's'} · ${s.overdue.visits} visit${s.overdue.visits === 1 ? '' : 's'}`],
        ['Low-stock items', String(s.lowStockItems)],
        ['Average rating today', s.rating.count ? `${s.rating.average} / 5 from ${s.rating.count} review${s.rating.count === 1 ? '' : 's'}` : 'No reviews today'],
      ],
      highlight: s.tickets.safetyOpen.length ? `Safety first: ${s.tickets.safetyOpen.length} safety-related ticket${s.tickets.safetyOpen.length > 1 ? 's are' : ' is'} still open.` : undefined,
      cta: { text: 'Open the dashboard', url: s.dashboardLink },
    },
  });
}
