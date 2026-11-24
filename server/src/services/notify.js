// The ONLY place that sends email (Brevo HTTP API) or WhatsApp (WAHA, added on Day 2).
// Sending never throws: failures are logged and stored in the Notification collection,
// so a broken email can never break an order or payment request.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cloudinary from '../config/cloudinary.js';
import { config } from '../config/env.js';
import Notification from '../models/Notification.js';
import { getSettings } from './settings.js';
import { renderEmail, renderText, formatPKR, formatDate } from './emailTemplates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PUBLIC_ID = 'solarcare/brand/logo-mark';
const clientUrl = () => config.clientUrls[0] || 'http://localhost:5173';

// Upload the logo to Cloudinary once (if missing) and return a PNG URL for emails.
let logoPromise;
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

function paymentAccountsText(accounts = []) {
  if (!accounts.length) return 'Our team will share the payment account details with you.';
  return `Send the advance to: ${accounts.map((a) => [a.method, a.title, a.account].filter(Boolean).join(' — ')).join(' | ')}`;
}

// ---------- Event emails ----------

// Order placed -> customer
export async function notifyOrderPlaced({ order, customer, pkg }) {
  const { paymentAccounts } = await getSettings(['paymentAccounts']);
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
        `We have received your order for the ${pkg.name} solar system. To confirm it, please pay the advance and submit the transaction reference with a screenshot.`,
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

// Payment proof submitted -> customer + admin
export async function notifyPaymentProofReceived({ order, customer, pkg }) {
  const { adminNotificationEmail } = await getSettings(['adminNotificationEmail']);
  const rows = [
    ['Order ID', order.orderId],
    ['Package', `${pkg.name} (${pkg.capacityKw} kW)`],
    ['Advance amount', formatPKR(order.advanceAmount)],
    ['Transaction reference', order.payment.reference],
    ['Submitted', formatDate(order.payment.submittedAt)],
  ];

  const toCustomer = sendTemplated({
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
        'Thank you! Our team will verify your advance payment shortly. You will get another message as soon as it is verified, and then we will schedule your installation.',
      ],
      rows,
      cta: { text: 'Track your order', url: `${clientUrl()}/customer/orders/${order.orderId}` },
    },
  });

  const toAdmin = sendTemplated({
    to: adminNotificationEmail,
    toName: 'SolarCare Admin',
    type: 'payment_proof_admin',
    subject: `Verify payment: ${order.orderId} — ${formatPKR(order.advanceAmount)}`,
    payload: { orderId: order.orderId },
    content: {
      preheader: `${customer.name} submitted a payment proof for ${order.orderId}.`,
      label: 'Action needed',
      title: 'New payment proof to verify',
      paragraphs: [`${customer.name} has submitted an advance payment proof. Please check the reference and screenshot, then approve or reject it.`],
      rows: [['Customer', `${customer.name} · ${customer.phone || ''} · ${customer.email}`], ...rows],
      highlight: order.payment.proofUrl ? `Screenshot: ${order.payment.proofUrl}` : undefined,
      cta: { text: 'Open payment verification', url: `${clientUrl()}/admin/payments` },
    },
  });

  return Promise.all([toCustomer, toAdmin]);
}
