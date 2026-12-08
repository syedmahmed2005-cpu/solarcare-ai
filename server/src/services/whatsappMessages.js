// WhatsApp flow texts (WhatsApp module): every fixed message of the menu and the step-by-step
// flows, in English and Roman Urdu. Urdu-script chats get the Roman Urdu text. Texts are plain
// WhatsApp text with numbered choices, because WAHA buttons and list messages are not reliable.

// Flow prompts exist in two languages; an Urdu-script chat ('ur') uses Roman Urdu.
export const flowLanguage = (lang) => (lang === 'en' ? 'en' : 'roman');

const TEXTS = {
  // ----- Main menu and global commands -----
  welcome: {
    en: (name) => `Assalam-o-Alaikum${name ? ` ${name}` : ''}! Welcome to SolarCare.`,
    roman: (name) => `Assalam-o-Alaikum${name ? ` ${name}` : ''}! SolarCare mein khush aamdeed.`,
  },
  menu: {
    en: [
      '*SolarCare menu*',
      '1. Place an order (get your solar estimate)',
      '2. Book a technician',
      '3. Ask the AI assistant',
      '',
      'Reply with 1, 2 or 3.',
      'At any time: *menu*, *back*, *cancel*, or *agent* to reach our team.',
    ].join('\n'),
    roman: [
      '*SolarCare menu*',
      '1. Order karein (solar estimate lein)',
      '2. Technician book karein',
      '3. AI assistant se sawal poochein',
      '',
      '1, 2 ya 3 likh kar bhejein.',
      'Kisi bhi waqt: *menu*, *back*, *cancel*, ya hamari team se baat ke liye *agent*.',
    ].join('\n'),
  },
  menuHint: {
    en: 'Reply *menu* to place an order, book a technician or see all options.',
    roman: 'Order, technician booking aur baqi options ke liye *menu* likh kar bhejein.',
  },
  cancelled: {
    en: (what) => `Cancelled: ${what}. Nothing was saved.`,
    roman: (what) => `Cancel ho gaya: ${what}. Kuch save nahi hua.`,
  },
  nothingToCancel: {
    en: 'There is nothing to cancel right now.',
    roman: 'Is waqt cancel karne ke liye kuch nahi hai.',
  },
  restarted: {
    en: (what) => `Starting again: ${what}.`,
    roman: (what) => `Dobara shuru kar rahe hain: ${what}.`,
  },
  firstStep: {
    en: 'This is the first step, so there is nothing to go back to. Reply *cancel* to stop.',
    roman: 'Yeh pehla step hai, is liye peeche kuch nahi. Rokne ke liye *cancel* bhejein.',
  },
  expired: {
    en: (what) => `Your earlier request (${what}) was not finished within 24 hours, so it was closed. Nothing was saved.`,
    roman: (what) => `Aap ki pichli request (${what}) 24 ghante mein mukammal nahi hui, is liye band kar di gayi. Kuch save nahi hua.`,
  },
  welcomeBack: {
    en: (what) => `Welcome back! Let's continue ${what}. (Reply *cancel* to stop.)`,
    roman: (what) => `Khush aamdeed! ${what} wahin se jari rakhte hain. (Rokne ke liye *cancel* bhejein.)`,
  },
  resume: {
    en: (what) => `To continue ${what}:`,
    roman: (what) => `${what} jari rakhne ke liye:`,
  },
  imageNotExpected: {
    en: 'I am not expecting a picture at this step.',
    roman: 'Is step par tasveer ki zaroorat nahi hai.',
  },
  textExpected: {
    en: 'Please reply with text for this step.',
    roman: 'Is step ke liye text mein jawab dein.',
  },

  // ----- Option 3: AI assistant -----
  assistantStart: {
    en: 'You are chatting with the SolarCare AI assistant. Ask your question about solar systems, your order, payment, warranty or a problem.\nReply *menu* to go back.',
    roman: 'Ab aap SolarCare AI assistant se baat kar rahe hain. Solar system, order, payment, warranty ya kisi maslay ke baare mein sawal poochein.\nWapas jane ke liye *menu* bhejein.',
  },

  // ----- Until the order and booking flows are switched on -----
  orderOnWebsite: {
    en: (link) => `You can get your estimate and place the order here: ${link}`,
    roman: (link) => `Apna estimate aur order yahan se karein: ${link}`,
  },
  bookingOnWebsite: {
    en: (link) => `You can report the problem and book a technician here: ${link}`,
    roman: (link) => `Masla report karne aur technician book karne ke liye: ${link}`,
  },

  // ----- Names of the flows inside other sentences -----
  flowBooking: { en: 'your technician booking', roman: 'aap ki technician booking' },
  flowRating: { en: 'your rating', roman: 'aap ki rating' },
};

// The text for `key` in the chat's language (functions are called with the given values).
export function say(lang, key, ...args) {
  const entry = TEXTS[key];
  if (!entry) throw new Error(`Unknown WhatsApp text: ${key}`);
  const text = entry[flowLanguage(lang)];
  return typeof text === 'function' ? text(...args) : text;
}

// Adds the texts of one flow file (order, payment, booking, rating) to the shared list.
export function addTexts(texts) {
  Object.assign(TEXTS, texts);
}
