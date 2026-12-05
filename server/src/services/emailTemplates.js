// Email design for services/notify.js: one themed, table-based HTML layout (navy header with
// logo, orange label, green button) plus a plain-text version. Works in Gmail and Outlook.
const C = {
  navy: '#0B1A2B',
  navy2: '#0F2A3A',
  orange: '#D97706',
  green: '#10B981',
  greenDark: '#047857',
  text: '#1F3445',
  muted: '#586D7C',
  line: '#E8E1D5',
  page: '#F6EFE4',
};

// Escapes text for safe use inside HTML.
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Money in rupees, e.g. "Rs 525,000".
export const formatPKR = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;
// Date in Pakistan time, e.g. "5 Dec 2026".
export const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }) : '—';

const MAX_EMAIL_PHOTOS = 12;

// Small, fast-loading copy of a Cloudinary image for the email (the link opens the full photo).
function photoThumbnail(url) {
  return String(url).includes('/upload/') ? String(url).replace('/upload/', '/upload/c_fill,w_520,h_390,q_auto,f_jpg/') : url;
}

// Two-column grid of job photos; each thumbnail links to the full-size image.
function photosHtml(photos, title) {
  const shown = photos.slice(0, MAX_EMAIL_PHOTOS);
  const rows = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));
  const cell = (url, n) => `<td width="50%" style="padding:5px;vertical-align:top">
      <a href="${esc(url)}" target="_blank" style="display:block;text-decoration:none">
        <img src="${esc(photoThumbnail(url))}" alt="Photo ${n}" width="260" style="display:block;width:100%;max-width:260px;height:auto;border:0;border-radius:10px;background:${C.line}">
      </a>
    </td>`;
  const more = photos.length > shown.length ? `<p style="margin:8px 0 0;font-size:13px;color:${C.muted}">+ ${photos.length - shown.length} more photo(s) in your SolarCare account.</p>` : '';
  return `<div style="margin:22px 0 8px">
      <div style="font-size:13px;font-weight:700;color:${C.navy};margin-bottom:8px">${esc(title)} (${photos.length})</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
        ${rows.map((pair, r) => `<tr>${pair.map((url, c) => cell(url, r * 2 + c + 1)).join('')}${pair.length === 1 ? '<td width="50%"></td>' : ''}</tr>`).join('')}
      </table>
      <p style="margin:6px 0 0;font-size:12px;color:${C.muted}">Tap a photo to open it in full size.</p>
      ${more}
    </div>`;
}

/**
 * Renders a SolarCare email.
 * @param {object} o
 * @param {string} o.logoUrl      PNG logo URL (Cloudinary)
 * @param {string} o.preheader    Inbox preview text
 * @param {string} o.label        Small uppercase label
 * @param {string} o.title        Heading
 * @param {string[]} o.paragraphs Plain-text paragraphs (escaped)
 * @param {Array<[string,string]>} [o.rows] Key/value table
 * @param {string} [o.highlight]  Highlighted note box (plain text)
 * @param {string[]} [o.photos]   Photo URLs (Cloudinary) shown as a grid, e.g. installation photos
 * @param {string} [o.photosTitle] Heading above the photo grid
 * @param {{text:string,url:string}} [o.cta]
 * @param {string[]} [o.footerLines]
 */
// A row is [label, value] or [label, value, link URL].
export function renderEmail({ logoUrl, preheader = '', label, title, paragraphs = [], rows = [], highlight, photos = [], photosTitle = 'Photos', cta, footerLines = [] }) {
  const rowsHtml = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid ${C.line};border-radius:12px;border-collapse:separate;overflow:hidden">
        ${rows
          .map(
            ([k, v, url], i) => `<tr>
              <td style="padding:11px 16px;font-size:13px;color:${C.muted};${i ? `border-top:1px solid ${C.line};` : ''}width:42%">${esc(k)}</td>
              <td style="padding:11px 16px;font-size:14px;color:${C.navy};font-weight:600;${i ? `border-top:1px solid ${C.line};` : ''}">${url ? `<a href="${esc(url)}" style="color:${C.greenDark}">${esc(v)}</a>` : esc(v)}</td>
            </tr>`,
          )
          .join('')}
      </table>`
    : '';

  const highlightHtml = highlight
    ? `<div style="margin:20px 0;padding:14px 16px;border-left:4px solid ${C.green};background:#ECFDF5;border-radius:8px;font-size:14px;line-height:1.55;color:${C.greenDark}">${esc(highlight)}</div>`
    : '';

  const ctaHtml = cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px"><tr><td style="border-radius:12px;background:${C.green};background-image:linear-gradient(90deg,#22C55E,#10B981)">
        <a href="${esc(cta.url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:${C.navy};text-decoration:none;border-radius:12px">${esc(cta.text)}</a>
      </td></tr></table>`
    : '';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:Segoe UI,Helvetica,Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};padding:28px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid ${C.line}">
        <tr><td style="background:${C.navy};background-image:linear-gradient(135deg,${C.navy},${C.navy2});padding:22px 28px">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="padding-right:12px"><img src="${esc(logoUrl)}" width="44" height="44" alt="SolarCare" style="display:block;border:0;border-radius:10px"></td>
            <td>
              <div style="font-size:22px;font-weight:700;letter-spacing:-0.3px;line-height:1"><span style="color:#ffffff">Solar</span><span style="color:${C.green}">Care</span></div>
              <div style="margin-top:5px;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#FBBF24">Intelligent Solar Solutions</div>
            </td>
          </tr></table>
        </td></tr>
        <tr><td style="height:3px;background:${C.green};background-image:linear-gradient(90deg,#F59E0B,#22C55E,#10B981)"></td></tr>
        <tr><td style="padding:30px 28px 10px">
          ${label ? `<div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${C.orange}">${esc(label)}</div>` : ''}
          <h1 style="margin:8px 0 18px;font-size:24px;line-height:1.3;color:${C.navy}">${esc(title)}</h1>
          ${paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.text}">${esc(p)}</p>`).join('')}
          ${rowsHtml}
          ${highlightHtml}
          ${photos.length ? photosHtml(photos, photosTitle) : ''}
          ${ctaHtml}
        </td></tr>
        <tr><td style="padding:22px 28px 28px">
          <div style="border-top:1px solid ${C.line};padding-top:18px;font-size:12px;line-height:1.6;color:${C.muted}">
            ${footerLines.map((l) => `${esc(l)}<br>`).join('')}
            SolarCare AI · Intelligent Solar Solutions for a Sustainable Tomorrow
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// Plain-text version for email clients that do not show HTML.
export function renderText({ title, paragraphs = [], rows = [], highlight, photos = [], photosTitle = 'Photos', cta }) {
  return [
    `SolarCare — ${title}`,
    '',
    ...paragraphs,
    '',
    ...rows.map(([k, v, url]) => `${k}: ${v}${url ? ` — ${url}` : ''}`),
    highlight ? `\n${highlight}` : '',
    photos.length ? `\n${photosTitle}:\n${photos.map((url, i) => `${i + 1}. ${url}`).join('\n')}` : '',
    cta ? `\n${cta.text}: ${cta.url}` : '',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}
