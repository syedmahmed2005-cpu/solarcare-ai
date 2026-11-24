// Normalises Pakistani mobile numbers to the international form WhatsApp uses: 923001234567.
// Accepts "0300 1234567", "+92 300-1234567", "923001234567" or "3001234567".
export function normalizePkPhone(input) {
  if (!input) return '';
  let digits = String(input).replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('3')) digits = `92${digits}`;
  return digits;
}

export const isValidPkMobile = (normalized) => /^923\d{9}$/.test(normalized);
