// WhatsApp texts (WhatsApp module): every fixed message the backend writes, in English, Roman Urdu
// and Urdu. Design: emoji + *bold title*, a divider, the content, a divider, then a reply hint
// (💬 ...) or the brand line. Choices use 1️⃣ 2️⃣ ... with an icon, a bold label and an italic line;
// details are "icon Label: *value*"; notes are "> " quotes. No links: the website is only named.
// The n8n notifications use the same design (automation/n8n-workflows).
import { pkShortDate, pkClock } from '../utils/helpers.js';

// A date a few days ahead for "type a date such as ..." ("21 Dec"), so the example is always bookable.
const exampleDay = () => new Date(Date.now() + 5 * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });

export const DIVIDER = '━━━━━━━━━━━━━━';
const COMMANDS = '_menu · back · cancel · agent_';
const BRAND = {
  en: '_SolarCare AI · Clean energy, cared for_ ☀️',
  roman: '_SolarCare AI · Saaf energy, poora khayal_ ☀️',
  ur: '_سولر کیئر AI · صاف توانائی، پورا خیال_ ☀️',
};

// 1912105 -> "1,912,105".
const money = (amount) => Math.round(amount).toLocaleString('en-PK');

// A value for a bold or italic line: one line, without WhatsApp formatting characters.
const plain = (value) => String(value ?? '').replace(/[*_~`]+/g, ' ').replace(/\s+/g, ' ').trim() || '-';

// Building blocks of a message.
const card = (icon, title, body, footer) => [`${icon} *${title}*`, DIVIDER, ...[body].flat(), DIVIDER, footer].join('\n');
const row = (icon, label, value) => `${icon} ${label}: *${plain(value)}*`;
const numberIcon = (n) => (n < 10 ? `${n}\uFE0F\u20E3` : n === 10 ? '🔟' : `*${n}.*`);
// Choices: [icon, label, short line] each, numbered from 1, with a blank line between them.
const options = (items) => items.map(([icon, label, line], i) => `${numberIcon(i + 1)} ${icon} *${plain(label)}*\n      _${plain(line)}_`).join('\n\n');

// Reply hints at the bottom of the booking questions.
const hint = (text) => `💬 ${text}\n${COMMANDS}`;

// Booking question: title, the question, and how to answer.
const BOOKING = { en: 'Technician Booking', roman: 'Technician Booking', ur: 'ٹیکنیشن بکنگ' };
const bookingCard = (lang, body, reply) => card('🔧', BOOKING[lang], body, hint(reply));
// A reply that could not be used.
const CHECK = { en: 'Please Check Your Reply', roman: 'Apna Jawab Check Karein', ur: 'اپنا جواب چیک کریں' };
const checkCard = (lang, body, reply) => card('✏️', CHECK[lang], body, hint(reply));
const ASSISTANT = { en: 'SolarCare AI Assistant', roman: 'SolarCare AI Assistant', ur: 'سولر کیئر AI اسسٹنٹ' };
const ASSISTANT_HINT = {
  en: '💬 Reply *menu* for options or *agent* for our team',
  roman: '💬 Options ke liye *menu*, hamari team ke liye *agent* bhejein',
  ur: '💬 آپشنز کے لیے *menu*، ہماری ٹیم کے لیے *agent* بھیجیں',
};
const assistantCard = (lang, body) => card('🤖', ASSISTANT[lang], body, ASSISTANT_HINT[lang]);
const SUPPORT = { en: 'SolarCare Support', roman: 'SolarCare Support', ur: 'سولر کیئر سپورٹ' };
const supportCard = (lang, body) => card('📞', SUPPORT[lang], body, BRAND[lang]);

// The five ratings with their labels (the n8n rating request shows the same list).
const STAR_LABELS = {
  en: [['Poor', 'I am not satisfied'], ['Fair', 'It needs improvement'], ['Good', 'It was okay'], ['Very Good', 'I am happy with it'], ['Excellent', 'I loved the service']],
  roman: [['Kharab', 'Main mutmain nahi'], ['Guzara', 'Behtari ki zaroorat hai'], ['Acha', 'Theek tha'], ['Bohat Acha', 'Main khush hoon'], ['Behtareen', 'Service bohat pasand aayi']],
  ur: [['خراب', 'میں مطمئن نہیں'], ['گزارا', 'بہتری کی ضرورت ہے'], ['اچھا', 'ٹھیک تھا'], ['بہت اچھا', 'میں خوش ہوں'], ['بہترین', 'سروس بہت پسند آئی']],
};
const starOptions = (lang) => options(STAR_LABELS[lang].map(([label, line], i) => ['⭐'.repeat(i + 1), label, line]));
const starRow = (lang, label, stars) => `${'⭐'.repeat(stars)} ${label}: *${stars} / 5 · ${STAR_LABELS[lang][stars - 1][0]}*`;

// Ticket, date, time and technician lines of a visit.
const VISIT_LABELS = {
  en: ['Ticket', 'Date', 'Time', 'Technician', 'Phone'],
  roman: ['Ticket', 'Tareekh', 'Waqt', 'Technician', 'Phone'],
  ur: ['ٹکٹ', 'تاریخ', 'وقت', 'ٹیکنیشن', 'فون'],
};
const visitRows = (lang, ticketId, when, technician, phone) => {
  const [ticket, date, time, tech, tel] = VISIT_LABELS[lang];
  return [
    ...(ticketId ? [row('🎫', ticket, ticketId)] : []),
    row('📅', date, pkShortDate(when)),
    row('⏰', time, pkClock(when)),
    row('👷', tech, technician),
    ...(phone ? [row('📞', tel, `+${phone}`)] : []),
  ];
};

const SLOT_LINES = {
  en: ['Morning visit', 'Afternoon visit', 'Evening visit'],
  roman: ['Subah ki visit', 'Dopahar ki visit', 'Shaam ki visit'],
  ur: ['صبح کا وزٹ', 'دوپہر کا وزٹ', 'شام کا وزٹ'],
};
// A free visit start as a choice: date and time, with the part of the day under it.
const slotOption = (lang, start) => {
  const hour = (new Date(start).getUTCHours() + 5) % 24; // Pakistan time
  return ['🕒', `${pkShortDate(start)} · ${pkClock(start)}`, SLOT_LINES[lang][hour < 12 ? 0 : hour < 15 ? 1 : 2]];
};

const RESCUE = {
  en: '> 🚨 Smoke, fire or a shock? Leave the area and call *Rescue 1122*.',
  roman: '> 🚨 Dhuwan, aag ya current? Wahan se hat jayein aur *Rescue 1122* ko call karein.',
  ur: '> 🚨 دھواں، آگ یا کرنٹ؟ وہاں سے ہٹ جائیں اور *ریسکیو 1122* کو کال کریں۔',
};

// A text is either a whole message (built with card) or a part: a line, a "> " note or a "💬" reply
// hint that joinCards puts into the message it is sent with.
export const TEXTS = {
  // ----- Main menu and global commands -----
  menu: {
    en: (name, greet = true) => card('☀️', 'SolarCare AI', [
      `${greet ? `Assalam-o-Alaikum${name ? ` ${name}` : ''}! 👋 ` : ''}How can we help you today?`, '',
      options([['🛒', 'Place an Order', 'Get your solar estimate'], ['🔧', 'Book a Technician', 'Cleaning, repair or inspection'], ['🤖', 'AI Assistant', 'Ask anything about solar']]),
    ], hint('Reply with *1*, *2* or *3*')),
    roman: (name, greet = true) => card('☀️', 'SolarCare AI', [
      `${greet ? `Assalam-o-Alaikum${name ? ` ${name}` : ''}! 👋 ` : ''}Aaj hum aap ki kya madad karein?`, '',
      options([['🛒', 'Order Karein', 'Apna solar estimate lein'], ['🔧', 'Technician Book Karein', 'Safai, repair ya inspection'], ['🤖', 'AI Assistant', 'Solar ke baare mein kuch bhi poochein']]),
    ], hint('*1*, *2* ya *3* likh kar bhejein')),
    ur: (name, greet = true) => card('☀️', 'سولر کیئر AI', [
      `${greet ? `السلام علیکم${name ? ` ${name}` : ''}! 👋 ` : ''}آج ہم آپ کی کیا مدد کریں؟`, '',
      options([['🛒', 'آرڈر کریں', 'اپنا سولر تخمینہ لیں'], ['🔧', 'ٹیکنیشن بک کریں', 'صفائی، مرمت یا معائنہ'], ['🤖', 'AI اسسٹنٹ', 'سولر کے بارے میں کچھ بھی پوچھیں']]),
    ], hint('*1*، *2* یا *3* لکھ کر بھیجیں')),
  },
  menuHint: {
    en: '💬 Reply *menu* to order, book a technician or see all options',
    roman: '💬 Order, technician booking aur sab options ke liye *menu* bhejein',
    ur: '💬 آرڈر، ٹیکنیشن بکنگ اور سب آپشنز کے لیے *menu* بھیجیں',
  },
  cancelled: {
    en: (what) => `> ❌ We stopped ${what}. Nothing was saved.`,
    roman: (what) => `> ❌ ${what} rok di gayi hai. Kuch save nahi hua.`,
    ur: (what) => `> ❌ ${what} روک دی گئی ہے۔ کچھ محفوظ نہیں ہوا۔`,
  },
  restarted: {
    en: (what) => `> 🔄 Starting again: ${what}.`,
    roman: (what) => `> 🔄 Dobara shuru: ${what}.`,
    ur: (what) => `> 🔄 دوبارہ شروع: ${what}۔`,
  },
  firstStep: {
    en: card('↩️', 'First Step', 'This is the first question, so there is nothing to go back to.', hint('Answer the question, or reply *cancel* to stop')),
    roman: card('↩️', 'Pehla Step', 'Yeh pehla sawal hai, is se peeche kuch nahi.', hint('Sawal ka jawab dein, ya rokne ke liye *cancel* bhejein')),
    ur: card('↩️', 'پہلا مرحلہ', 'یہ پہلا سوال ہے، اس سے پیچھے کچھ نہیں۔', hint('سوال کا جواب دیں، یا روکنے کے لیے *cancel* بھیجیں')),
  },
  expired: {
    en: (what) => `> ⏳ We closed ${what} because it was not finished within 24 hours. Nothing was saved.`,
    roman: (what) => `> ⏳ ${what} 24 ghante mein mukammal nahi hui, is liye band kar di gayi. Kuch save nahi hua.`,
    ur: (what) => `> ⏳ ${what} 24 گھنٹے میں مکمل نہیں ہوئی، اس لیے بند کر دی گئی۔ کچھ محفوظ نہیں ہوا۔`,
  },
  welcomeBack: {
    en: (what) => `> 👋 Welcome back! Let's continue ${what}.`,
    roman: (what) => `> 👋 Khush aamdeed! ${what} wahin se jari rakhte hain.`,
    ur: (what) => `> 👋 خوش آمدید! ${what} وہیں سے جاری رکھتے ہیں۔`,
  },
  resume: {
    en: (what) => `> ➡️ Now let's continue ${what}.`,
    roman: (what) => `> ➡️ Ab ${what} jari rakhte hain.`,
    ur: (what) => `> ➡️ اب ${what} جاری رکھتے ہیں۔`,
  },
  imageNotExpected: {
    en: '> 🖼️ A picture is not needed at this step.',
    roman: '> 🖼️ Is step par tasveer ki zaroorat nahi.',
    ur: '> 🖼️ اس مرحلے پر تصویر کی ضرورت نہیں۔',
  },
  textExpected: {
    en: '> ✏️ Please answer this step with text.',
    roman: '> ✏️ Is step ka jawab likh kar dein.',
    ur: '> ✏️ اس مرحلے کا جواب لکھ کر دیں۔',
  },

  // ----- Option 1: orders are placed on the website -----
  orderOnWebsite: {
    en: card('🛒', 'Place an Order', ['Your solar estimate takes about a minute:', '', '🌐 Visit the *SolarCare website*', '📝 Open *Get Estimate*', '💰 See your system and its price', '✅ Place your order there', '', '> Keep your electricity bill ready: we need your monthly units.'], '💬 Reply *menu* to go back'),
    roman: card('🛒', 'Order Karein', ['Solar estimate mein taqreeban ek minute lagta hai:', '', '🌐 *SolarCare website* par jayein', '📝 *Get Estimate* kholein', '💰 Apna system aur qeemat dekhein', '✅ Wahin se order karein', '', '> Bijli ka bill sath rakhein: mahana units chahiye honge.'], '💬 Wapas jane ke liye *menu* bhejein'),
    ur: card('🛒', 'آرڈر کریں', ['سولر تخمینے میں تقریباً ایک منٹ لگتا ہے:', '', '🌐 *سولر کیئر ویب سائٹ* پر جائیں', '📝 *Get Estimate* کھولیں', '💰 اپنا سسٹم اور قیمت دیکھیں', '✅ وہیں سے آرڈر کریں', '', '> بجلی کا بل ساتھ رکھیں: ماہانہ یونٹ درکار ہوں گے۔'], '💬 واپس جانے کے لیے *menu* بھیجیں'),
  },
  bookingOnWebsite: {
    en: card('🔧', BOOKING.en, ['🌐 Log in to the *SolarCare website*', '🎫 Open *Support Tickets*', '📅 Report the problem and book a visit'], '💬 Reply *menu* to go back'),
    roman: card('🔧', BOOKING.roman, ['🌐 *SolarCare website* par login karein', '🎫 *Support Tickets* kholein', '📅 Masla batayein aur visit book karein'], '💬 Wapas jane ke liye *menu* bhejein'),
    ur: card('🔧', BOOKING.ur, ['🌐 *سولر کیئر ویب سائٹ* پر لاگ اِن کریں', '🎫 *Support Tickets* کھولیں', '📅 مسئلہ بتائیں اور وزٹ بک کریں'], '💬 واپس جانے کے لیے *menu* بھیجیں'),
  },

  // ----- Option 3: AI assistant -----
  assistantStart: {
    en: card('🤖', ASSISTANT.en, ['Ask me anything about:', '', '☀️ Solar systems and prices', '📦 Your order and payments', '🛡️ Your warranty', '🛠️ A problem with your system'], '💬 Type your question, or reply *menu* to go back'),
    roman: card('🤖', ASSISTANT.roman, ['In ke baare mein poochein:', '', '☀️ Solar systems aur qeematein', '📦 Aap ka order aur payments', '🛡️ Aap ki warranty', '🛠️ System ka koi masla'], '💬 Apna sawal likhein, ya wapas jane ke liye *menu* bhejein'),
    ur: card('🤖', ASSISTANT.ur, ['ان کے بارے میں پوچھیں:', '', '☀️ سولر سسٹم اور قیمتیں', '📦 آپ کا آرڈر اور ادائیگیاں', '🛡️ آپ کی وارنٹی', '🛠️ سسٹم کا کوئی مسئلہ'], '💬 اپنا سوال لکھیں، یا واپس جانے کے لیے *menu* بھیجیں'),
  },
  // The assistant's own answer (already cleaned by formatAnswer).
  assistantAnswer: {
    en: (answer) => assistantCard('en', answer),
    roman: (answer) => assistantCard('roman', answer),
    ur: (answer) => assistantCard('ur', answer),
  },
  // Account and package lines shown when Gemini cannot answer. facts: { kind, lines }
  assistantFacts: {
    en: ({ kind, lines }) => assistantCard('en', [{ tickets: '🎫 Your recent support tickets:', packages: '☀️ Our standard packages:', orders: '📦 Your latest orders:' }[kind], '', lines]),
    roman: ({ kind, lines }) => assistantCard('roman', [{ tickets: '🎫 Aap ke haaliya support tickets:', packages: '☀️ Hamare standard packages:', orders: '📦 Aap ke haaliya orders:' }[kind], '', lines]),
    ur: ({ kind, lines }) => assistantCard('ur', [{ tickets: '🎫 آپ کے حالیہ سپورٹ ٹکٹ:', packages: '☀️ ہمارے معیاری پیکجز:', orders: '📦 آپ کے حالیہ آرڈر:' }[kind], '', lines]),
  },
  // Fixed assistant answers (assistant.js names one of these in answer.fixedReply).
  assistantHazard: {
    en: card('⚠️', 'Safety First', ['This may be an electrical danger.', '', '🚷 Keep everyone away from the system', '✋ Do not touch the panels, wires, inverter, battery or breakers', '', RESCUE.en], BRAND.en),
    roman: card('⚠️', 'Pehle Safety', ['Yeh bijli ka khatra ho sakta hai.', '', '🚷 Sab ko system se door rakhein', '✋ Panels, wires, inverter, battery ya breakers ko haath na lagayein', '', RESCUE.roman], BRAND.roman),
    ur: card('⚠️', 'پہلے حفاظت', ['یہ بجلی کا خطرہ ہو سکتا ہے۔', '', '🚷 سب کو سسٹم سے دور رکھیں', '✋ پینل، تاروں، انورٹر، بیٹری یا بریکر کو ہاتھ نہ لگائیں', '', RESCUE.ur], BRAND.ur),
  },
  assistantSecret: {
    en: card('🔒', 'Keep Your Details Safe', ['Please never send these in this chat:', '', '🔑 Passwords, PINs or OTPs', '🪪 Your CNIC', '💳 Full card or account numbers', '', '> Already shared one? Change it now.'], BRAND.en),
    roman: card('🔒', 'Apni Maloomat Mehfooz Rakhein', ['Is chat mein yeh kabhi na bhejein:', '', '🔑 Password, PIN ya OTP', '🪪 Apna CNIC', '💳 Poora card ya account number', '', '> Bhej diya hai? Usay foran tabdeel kar lein.'], BRAND.roman),
    ur: card('🔒', 'اپنی معلومات محفوظ رکھیں', ['اس چیٹ میں یہ کبھی نہ بھیجیں:', '', '🔑 پاس ورڈ، PIN یا OTP', '🪪 اپنا شناختی کارڈ', '💳 پورا کارڈ یا اکاؤنٹ نمبر', '', '> بھیج دیا ہے؟ اسے فوراً تبدیل کر لیں۔'], BRAND.ur),
  },
  assistantPrivate: {
    en: assistantCard('en', ['I cannot share internal or private information.', '', '> I can help with packages, estimates, orders, payments, warranties and safe troubleshooting.']),
    roman: assistantCard('roman', ['Main andaruni ya zaati maloomat nahi de sakta.', '', '> Packages, estimate, orders, payments, warranty aur mehfooz troubleshooting mein madad kar sakta hoon.']),
    ur: assistantCard('ur', ['میں اندرونی یا نجی معلومات نہیں دے سکتا۔', '', '> پیکجز، تخمینہ، آرڈر، ادائیگی، وارنٹی اور محفوظ ٹربل شوٹنگ میں مدد کر سکتا ہوں۔']),
  },
  assistantGreeting: {
    en: assistantCard('en', ['Assalam-o-Alaikum! 👋 What would you like to know?', '', '> I can help with packages, estimates, orders, payments, warranties, support tickets and safe troubleshooting.']),
    roman: assistantCard('roman', ['Assalam-o-Alaikum! 👋 Aap kya poochna chahte hain?', '', '> Packages, estimate, orders, payments, warranty, support tickets aur mehfooz troubleshooting mein madad kar sakta hoon.']),
    ur: assistantCard('ur', ['السلام علیکم! 👋 آپ کیا پوچھنا چاہتے ہیں؟', '', '> پیکجز، تخمینہ، آرڈر، ادائیگی، وارنٹی، سپورٹ ٹکٹ اور محفوظ ٹربل شوٹنگ میں مدد کر سکتا ہوں۔']),
  },
  assistantOutOfScope: {
    en: assistantCard('en', ['Sorry, I can only help with SolarCare topics. 🙏', '', '> Ask me about solar systems, packages, orders, payments, warranties, maintenance or support tickets.']),
    roman: assistantCard('roman', ['Maazrat, main sirf SolarCare ke mozuaat mein madad kar sakta hoon. 🙏', '', '> Solar systems, packages, orders, payments, warranty, maintenance ya support tickets ke baare mein poochein.']),
    ur: assistantCard('ur', ['معذرت، میں صرف سولر کیئر کے موضوعات میں مدد کر سکتا ہوں۔ 🙏', '', '> سولر سسٹم، پیکجز، آرڈر، ادائیگی، وارنٹی، دیکھ بھال یا سپورٹ ٹکٹ کے بارے میں پوچھیں۔']),
  },
  assistantUnverified: {
    en: assistantCard('en', ['I could not find a verified answer to this just now.', '', '> You can also ask it in different words.']),
    roman: assistantCard('roman', ['Mujhe abhi is ka tasdeeq shuda jawab nahi mila.', '', '> Aap sawal doosre alfaaz mein bhi pooch sakte hain.']),
    ur: assistantCard('ur', ['مجھے ابھی اس کا تصدیق شدہ جواب نہیں ملا۔', '', '> آپ سوال دوسرے الفاظ میں بھی پوچھ سکتے ہیں۔']),
  },

  // ----- Option 2: book a technician -----
  bookCategory: {
    en: bookingCard('en', ['What kind of problem is it?', '', options([['🔌', 'No Power', 'The system gives no electricity'], ['📉', 'Low Output', 'Fewer units than usual'], ['🚨', 'Inverter Error', 'A code or red light on the inverter'], ['🪟', 'Panel Damage', 'A cracked or broken panel'], ['⚡', 'Wiring / Electrical', 'Sparks, loose or burnt wires'], ['🧼', 'Other / Maintenance', 'Cleaning or a check-up']])], 'Reply with a number, or describe the problem'),
    roman: bookingCard('roman', ['Masla kis qisam ka hai?', '', options([['🔌', 'Bijli Nahi Aa Rahi', 'System se bijli nahi mil rahi'], ['📉', 'Units Kam Hain', 'Pehle se kam units ban rahe hain'], ['🚨', 'Inverter Error', 'Inverter par code ya laal light'], ['🪟', 'Panel Damage', 'Panel toota ya crack hai'], ['⚡', 'Wiring / Electrical', 'Chingari, dheeli ya jali hui wires'], ['🧼', 'Kuch Aur / Maintenance', 'Safai ya check-up']])], 'Number bhejein, ya masla likh dein'),
    ur: bookingCard('ur', ['مسئلہ کس قسم کا ہے؟', '', options([['🔌', 'بجلی نہیں آ رہی', 'سسٹم سے بجلی نہیں مل رہی'], ['📉', 'یونٹ کم ہیں', 'پہلے سے کم یونٹ بن رہے ہیں'], ['🚨', 'انورٹر کی خرابی', 'انورٹر پر کوڈ یا لال لائٹ'], ['🪟', 'پینل کو نقصان', 'پینل ٹوٹا یا کریک ہے'], ['⚡', 'وائرنگ / بجلی', 'چنگاری، ڈھیلی یا جلی ہوئی تاریں'], ['🧼', 'کچھ اور / دیکھ بھال', 'صفائی یا چیک اپ']])], 'نمبر بھیجیں، یا مسئلہ لکھ دیں'),
  },
  bookCategoryHint: {
    en: checkCard('en', 'I could not match that to a problem.', 'Reply with *1* to *6*, or describe the problem in a sentence'),
    roman: checkCard('roman', 'Main is se masla samajh nahi saka.', '*1* se *6* tak number bhejein, ya masla ek jumlay mein likhein'),
    ur: checkCard('ur', 'میں اس سے مسئلہ سمجھ نہیں سکا۔', '*1* سے *6* تک نمبر بھیجیں، یا مسئلہ ایک جملے میں لکھیں'),
  },
  bookIssue: {
    en: bookingCard('en', ['📝 Please describe the problem.', '', '> What happens, and since when?'], 'Write a few words'),
    roman: bookingCard('roman', ['📝 Masla bayan karein.', '', '> Kya ho raha hai, aur kab se?'], 'Chand alfaaz likhein'),
    ur: bookingCard('ur', ['📝 مسئلہ بیان کریں۔', '', '> کیا ہو رہا ہے، اور کب سے؟'], 'چند الفاظ لکھیں'),
  },
  bookIssueHint: {
    en: checkCard('en', 'Please write a little more about the problem.', 'Write at least a few words'),
    roman: checkCard('roman', 'Maslay ke baare mein thora aur likhein.', 'Kam az kam chand alfaaz likhein'),
    ur: checkCard('ur', 'مسئلے کے بارے میں تھوڑا اور لکھیں۔', 'کم از کم چند الفاظ لکھیں'),
  },
  bookUrgent: {
    en: `> ⚠️ *Safety first:* keep everyone away and do not touch the panels, inverter, battery or wires.\n${RESCUE.en}\n> 🚐 We will book the earliest technician visit.`,
    roman: `> ⚠️ *Pehle safety:* sab ko door rakhein aur panels, inverter, battery ya wires ko haath na lagayein.\n${RESCUE.roman}\n> 🚐 Hum sab se pehli technician visit book karenge.`,
    ur: `> ⚠️ *پہلے حفاظت:* سب کو دور رکھیں اور پینل، انورٹر، بیٹری یا تاروں کو ہاتھ نہ لگائیں۔\n${RESCUE.ur}\n> 🚐 ہم سب سے پہلا ٹیکنیشن وزٹ بک کریں گے۔`,
  },
  bookSafetyAdvice: {
    en: `> ⚠️ *Safety first:* until the technician has checked it, keep everyone away and do not touch the panels, inverter, battery or wires.\n${RESCUE.en}`,
    roman: `> ⚠️ *Pehle safety:* jab tak technician check na kar le, sab ko door rakhein aur panels, inverter, battery ya wires ko haath na lagayein.\n${RESCUE.roman}`,
    ur: `> ⚠️ *پہلے حفاظت:* جب تک ٹیکنیشن چیک نہ کر لے، سب کو دور رکھیں اور پینل، انورٹر، بیٹری یا تاروں کو ہاتھ نہ لگائیں۔\n${RESCUE.ur}`,
  },
  // systems: [{ orderId, name }]
  bookSystem: {
    en: (systems) => bookingCard('en', ['Which system is this about?', '', options([...systems.map((s) => ['☀️', s.orderId, s.name]), ['🏠', 'Another System', 'Not installed by SolarCare']])], 'Reply with a number'),
    roman: (systems) => bookingCard('roman', ['Yeh kis system ke baare mein hai?', '', options([...systems.map((s) => ['☀️', s.orderId, s.name]), ['🏠', 'Koi Aur System', 'Jo SolarCare ne install nahi kiya']])], 'Number bhejein'),
    ur: (systems) => bookingCard('ur', ['یہ کس سسٹم کے بارے میں ہے؟', '', options([...systems.map((s) => ['☀️', s.orderId, s.name]), ['🏠', 'کوئی اور سسٹم', 'جو سولر کیئر نے نہیں لگایا']])], 'نمبر بھیجیں'),
  },
  bookChoiceHint: {
    en: (max) => checkCard('en', 'That is not one of the choices.', `Reply with a number from *1* to *${max}*`),
    roman: (max) => checkCard('roman', 'Yeh in options mein se nahi hai.', `*1* se *${max}* tak number bhejein`),
    ur: (max) => checkCard('ur', 'یہ ان آپشنز میں سے نہیں ہے۔', `*1* سے *${max}* تک نمبر بھیجیں`),
  },
  bookName: {
    en: bookingCard('en', '👤 May I have your full name?', 'Type your name'),
    roman: bookingCard('roman', '👤 Aap ka poora naam kya hai?', 'Apna naam likhein'),
    ur: bookingCard('ur', '👤 آپ کا پورا نام کیا ہے؟', 'اپنا نام لکھیں'),
  },
  bookNameHint: {
    en: checkCard('en', ['Please send your name in letters.', '', '> For example: Ahmed Khan'], 'Type your name'),
    roman: checkCard('roman', ['Apna naam huroof mein bhejein.', '', '> Maslan: Ahmed Khan'], 'Apna naam likhein'),
    ur: checkCard('ur', ['اپنا نام حروف میں بھیجیں۔', '', '> مثلاً: احمد خان'], 'اپنا نام لکھیں'),
  },
  bookAddress: {
    en: (saved) => bookingCard('en', ['📍 Where should the technician come?', '', saved ? options([['🏠', 'My Saved Address', saved]]) : '> For example: House 12, Street 4, Block B'], saved ? 'Reply *1*, or type another address' : 'Type the house number and street'),
    roman: (saved) => bookingCard('roman', ['📍 Technician kahan aaye?', '', saved ? options([['🏠', 'Mera Saved Address', saved]]) : '> Maslan: House 12, Street 4, Block B'], saved ? '*1* bhejein, ya doosra address likhein' : 'Ghar ka number aur street likhein'),
    ur: (saved) => bookingCard('ur', ['📍 ٹیکنیشن کہاں آئے؟', '', saved ? options([['🏠', 'میرا محفوظ پتہ', saved]]) : '> مثلاً: مکان 12، گلی 4، بلاک بی'], saved ? '*1* بھیجیں، یا دوسرا پتہ لکھیں' : 'گھر کا نمبر اور گلی لکھیں'),
  },
  bookAddressHint: {
    en: checkCard('en', ['That address looks too short.', '', '> For example: House 12, Street 4, Block B'], 'Type the house number and street'),
    roman: checkCard('roman', ['Yeh address mukammal nahi lagta.', '', '> Maslan: House 12, Street 4, Block B'], 'Ghar ka number aur street likhein'),
    ur: checkCard('ur', ['یہ پتہ مکمل نہیں لگتا۔', '', '> مثلاً: مکان 12، گلی 4، بلاک بی'], 'گھر کا نمبر اور گلی لکھیں'),
  },
  bookArea: {
    en: bookingCard('en', ['🗺️ Which area of Lahore is it in?', '', '> For example: Johar Town or DHA Phase 5'], 'Type the area'),
    roman: bookingCard('roman', ['🗺️ Yeh Lahore ke kis area mein hai?', '', '> Maslan: Johar Town ya DHA Phase 5'], 'Area ka naam likhein'),
    ur: bookingCard('ur', ['🗺️ یہ لاہور کے کس علاقے میں ہے؟', '', '> مثلاً: جوہر ٹاؤن یا ڈی ایچ اے فیز 5'], 'علاقے کا نام لکھیں'),
  },
  bookAreaHint: {
    en: checkCard('en', ['Please send the name of the area.', '', '> For example: Johar Town'], 'Type the area'),
    roman: checkCard('roman', ['Area ka naam bhejein.', '', '> Maslan: Johar Town'], 'Area ka naam likhein'),
    ur: checkCard('ur', ['علاقے کا نام بھیجیں۔', '', '> مثلاً: جوہر ٹاؤن'], 'علاقے کا نام لکھیں'),
  },
  // days: the next three days as text, starting tomorrow.
  bookDate: {
    en: (days) => bookingCard('en', ['Which day suits you for the visit?', '', options(days.map((d, i) => ['📅', d, ['Tomorrow', 'In 2 days', 'In 3 days'][i]]))], `Reply with a number, or type a date such as *${exampleDay()}*`),
    roman: (days) => bookingCard('roman', ['Visit ke liye kaun sa din theek hai?', '', options(days.map((d, i) => ['📅', d, ['Kal', '2 din baad', '3 din baad'][i]]))], `Number bhejein, ya tareekh likhein jaise *${exampleDay()}*`),
    ur: (days) => bookingCard('ur', ['وزٹ کے لیے کون سا دن ٹھیک ہے؟', '', options(days.map((d, i) => ['📅', d, ['کل', '2 دن بعد', '3 دن بعد'][i]]))], `نمبر بھیجیں، یا تاریخ لکھیں جیسے *${exampleDay()}*`),
  },
  bookDateHint: {
    en: (problem, last) => checkCard('en', { early: 'Visits can be booked from tomorrow onwards.', late: `Visits can be booked up to *${last}*.`, unknown: 'I could not read that date.' }[problem], `Reply *1*, *2* or *3*, or type a date such as *${exampleDay()}*`),
    roman: (problem, last) => checkCard('roman', { early: 'Visit kal ya us ke baad ke liye book ho sakti hai.', late: `Visit *${last}* tak book ho sakti hai.`, unknown: 'Yeh tareekh samajh nahi aayi.' }[problem], `*1*, *2* ya *3* bhejein, ya tareekh likhein jaise *${exampleDay()}*`),
    ur: (problem, last) => checkCard('ur', { early: 'وزٹ کل یا اس کے بعد کے لیے بک ہو سکتا ہے۔', late: `وزٹ *${last}* تک بک ہو سکتا ہے۔`, unknown: 'یہ تاریخ سمجھ نہیں آئی۔' }[problem], `*1*، *2* یا *3* بھیجیں، یا تاریخ لکھیں جیسے *${exampleDay()}*`),
  },
  bookWindow: {
    en: bookingCard('en', ['What time of day suits you?', '', options([['🌅', 'Morning', '9:00 AM to 12:00 PM'], ['☀️', 'Afternoon', '12:00 PM to 3:00 PM'], ['🌇', 'Evening', '3:00 PM to 6:00 PM'], ['🕒', 'Any Time', 'The first free time that day']])], 'Reply with a number'),
    roman: bookingCard('roman', ['Din ka kaun sa waqt theek hai?', '', options([['🌅', 'Subah', '9:00 AM se 12:00 PM'], ['☀️', 'Dopahar', '12:00 PM se 3:00 PM'], ['🌇', 'Shaam', '3:00 PM se 6:00 PM'], ['🕒', 'Koi Bhi Waqt', 'Us din ka pehla free waqt']])], 'Number bhejein'),
    ur: bookingCard('ur', ['دن کا کون سا وقت ٹھیک ہے؟', '', options([['🌅', 'صبح', '9:00 AM سے 12:00 PM'], ['☀️', 'دوپہر', '12:00 PM سے 3:00 PM'], ['🌇', 'شام', '3:00 PM سے 6:00 PM'], ['🕒', 'کوئی بھی وقت', 'اس دن کا پہلا فارغ وقت']])], 'نمبر بھیجیں'),
  },
  windowName: {
    en: (key) => ({ morning: 'morning', afternoon: 'afternoon', evening: 'evening', any: 'any time' }[key]),
    roman: (key) => ({ morning: 'subah', afternoon: 'dopahar', evening: 'shaam', any: 'koi bhi waqt' }[key]),
    ur: (key) => ({ morning: 'صبح', afternoon: 'دوپہر', evening: 'شام', any: 'کوئی بھی وقت' }[key]),
  },
  bookEarliest: { en: 'Earliest available visit (safety)', roman: 'Sab se pehli visit (safety)', ur: 'سب سے پہلا وزٹ (حفاظت)' },
  bookOtherSystem: { en: 'Not installed by SolarCare', roman: 'SolarCare ka install kiya hua nahi', ur: 'سولر کیئر کا لگایا ہوا نہیں' },
  // Exact wording approved by the business; kept in English in every chat.
  bookInspection: {
    en: '> ℹ️ Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
    roman: '> ℹ️ Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
    ur: '> ℹ️ Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
  },
  bookSummary: {
    en: (s) => card('📋', 'Check Your Booking', [row('🛠️', 'Problem', s.category), row('📝', 'Details', s.issue), row('☀️', 'System', s.system), row('📍', 'Address', s.address), row('📅', 'Preferred time', s.when), ...(s.inspection ? ['', s.inspection] : [])], '💬 Reply *confirm* to book\n_back to change · cancel to stop_'),
    roman: (s) => card('📋', 'Apni Booking Check Karein', [row('🛠️', 'Masla', s.category), row('📝', 'Tafseel', s.issue), row('☀️', 'System', s.system), row('📍', 'Address', s.address), row('📅', 'Pasandeeda waqt', s.when), ...(s.inspection ? ['', s.inspection] : [])], '💬 Book karne ke liye *confirm* bhejein\n_badalne ke liye back · rokne ke liye cancel_'),
    ur: (s) => card('📋', 'اپنی بکنگ چیک کریں', [row('🛠️', 'مسئلہ', s.category), row('📝', 'تفصیل', s.issue), row('☀️', 'سسٹم', s.system), row('📍', 'پتہ', s.address), row('📅', 'پسندیدہ وقت', s.when), ...(s.inspection ? ['', s.inspection] : [])], '💬 بک کرنے کے لیے *confirm* بھیجیں\n_بدلنے کے لیے back · روکنے کے لیے cancel_'),
  },
  bookConfirmHint: {
    en: card('✏️', CHECK.en, 'Your visit is not booked yet.', '💬 Reply *confirm* to book\n_back to change · cancel to stop_'),
    roman: card('✏️', CHECK.roman, 'Aap ki visit abhi book nahi hui.', '💬 Book karne ke liye *confirm* bhejein\n_badalne ke liye back · rokne ke liye cancel_'),
    ur: card('✏️', CHECK.ur, 'آپ کا وزٹ ابھی بک نہیں ہوا۔', '💬 بک کرنے کے لیے *confirm* بھیجیں\n_بدلنے کے لیے back · روکنے کے لیے cancel_'),
  },
  // slots: the start times of the next free visits.
  bookSlots: {
    en: (wanted, slots) => card('📅', 'Choose Another Time', [`Sorry, no technician is free on *${wanted}*. These times are free:`, '', options([...slots.map((s) => slotOption('en', s)), ['📞', 'None of These', 'Our team will contact you']])], hint('Reply with a number')),
    roman: (wanted, slots) => card('📅', 'Doosra Waqt Chunein', [`Maazrat, *${wanted}* ko koi technician free nahi. Yeh waqt free hain:`, '', options([...slots.map((s) => slotOption('roman', s)), ['📞', 'In Mein Se Koi Nahi', 'Hamari team rabta karegi']])], hint('Number bhejein')),
    ur: (wanted, slots) => card('📅', 'دوسرا وقت چنیں', [`معذرت، *${wanted}* کو کوئی ٹیکنیشن فارغ نہیں۔ یہ اوقات فارغ ہیں:`, '', options([...slots.map((s) => slotOption('ur', s)), ['📞', 'ان میں سے کوئی نہیں', 'ہماری ٹیم رابطہ کرے گی']])], hint('نمبر بھیجیں')),
  },
  bookSlotTaken: {
    en: '> ⏳ That time has just been taken by another booking.',
    roman: '> ⏳ Yeh waqt abhi kisi aur booking ne le liya hai.',
    ur: '> ⏳ یہ وقت ابھی کسی اور بکنگ نے لے لیا ہے۔',
  },
  bookDone: {
    en: (ticketId, when, technician, phone) => card('✅', 'Visit Booked!', [...visitRows('en', ticketId, when, technician, phone), '', '> The technician will call you before arriving.'], BRAND.en),
    roman: (ticketId, when, technician, phone) => card('✅', 'Visit Book Ho Gayi!', [...visitRows('roman', ticketId, when, technician, phone), '', '> Technician aane se pehle aap ko call karega.'], BRAND.roman),
    ur: (ticketId, when, technician, phone) => card('✅', 'وزٹ بک ہو گیا!', [...visitRows('ur', ticketId, when, technician, phone), '', '> ٹیکنیشن آنے سے پہلے آپ کو کال کرے گا۔'], BRAND.ur),
  },
  bookExistingVisit: {
    en: (ticketId, when, technician, phone) => card('📅', 'Visit Already Booked', visitRows('en', ticketId, when, technician, phone), BRAND.en),
    roman: (ticketId, when, technician, phone) => card('📅', 'Visit Pehle Se Book Hai', visitRows('roman', ticketId, when, technician, phone), BRAND.roman),
    ur: (ticketId, when, technician, phone) => card('📅', 'وزٹ پہلے سے بک ہے', visitRows('ur', ticketId, when, technician, phone), BRAND.ur),
  },
  bookAnswerVisit: {
    en: '💬 Reply *1* to confirm this time or *2* for another time',
    roman: '💬 Yeh waqt confirm karne ke liye *1*, doosre waqt ke liye *2* bhejein',
    ur: '💬 یہ وقت کنفرم کرنے کے لیے *1*، دوسرے وقت کے لیے *2* بھیجیں',
  },
  bookExisting: {
    en: (ticketId) => `> 🎫 You already have ticket *${ticketId}* for this problem, so we added your new report to it.`,
    roman: (ticketId) => `> 🎫 Is maslay ka ticket *${ticketId}* pehle se khula hai, nayi report usi mein shamil kar di gayi hai.`,
    ur: (ticketId) => `> 🎫 اس مسئلے کا ٹکٹ *${ticketId}* پہلے سے کھلا ہے، نئی رپورٹ اسی میں شامل کر دی گئی ہے۔`,
  },
  bookNoVisit: {
    en: (ticketId) => card('📝', 'Request Saved', [row('🎫', 'Ticket', ticketId), '', '> Our team will contact you to arrange the visit time.'], BRAND.en),
    roman: (ticketId) => card('📝', 'Request Save Ho Gayi', [row('🎫', 'Ticket', ticketId), '', '> Hamari team visit ka waqt tay karne ke liye aap se rabta karegi.'], BRAND.roman),
    ur: (ticketId) => card('📝', 'درخواست محفوظ ہو گئی', [row('🎫', 'ٹکٹ', ticketId), '', '> ہماری ٹیم وزٹ کا وقت طے کرنے کے لیے آپ سے رابطہ کرے گی۔'], BRAND.ur),
  },
  bookTrack: {
    en: '🌐 Follow it on the SolarCare website under *Support Tickets*',
    roman: '🌐 SolarCare website par *Support Tickets* mein dekhein',
    ur: '🌐 سولر کیئر ویب سائٹ پر *Support Tickets* میں دیکھیں',
  },

  // ----- Overdue payment: no normal service ticket, but always an explanation -----
  walletBlocked: {
    en: (balance) => card('💳', 'Payment Overdue', ['Sorry, I cannot open a service request yet because the due date of a payment has passed.', '', row('💰', 'Unpaid balance', `PKR ${money(balance)}`), '🌐 Pay on the SolarCare website under *Wallet*', '', '> We will be happy to arrange the service once it is paid.', '> ⚠️ Sparks, smoke, a burning smell or a shock? Tell me right away and we will help at once.'], '💬 Reply *agent* to talk to our team'),
    roman: (balance) => card('💳', 'Payment Overdue', ['Maazrat, main abhi service request nahi khol sakta kyun ke ek payment ki due date guzar chuki hai.', '', row('💰', 'Baqi raqam', `PKR ${money(balance)}`), '🌐 SolarCare website par *Wallet* mein adaigi karein', '', '> Adaigi ke baad hum khushi se service ka intezam karenge.', '> ⚠️ Chingari, dhuwan, jalne ki boo ya current? Foran batayein, hum fori madad karenge.'], '💬 Hamari team se baat ke liye *agent* bhejein'),
    ur: (balance) => card('💳', 'ادائیگی میں تاخیر', ['معذرت، میں ابھی سروس کی درخواست نہیں کھول سکتا کیونکہ ایک ادائیگی کی آخری تاریخ گزر چکی ہے۔', '', row('💰', 'باقی رقم', `PKR ${money(balance)}`), '🌐 سولر کیئر ویب سائٹ پر *Wallet* میں ادائیگی کریں', '', '> ادائیگی کے بعد ہم خوشی سے سروس کا انتظام کریں گے۔', '> ⚠️ چنگاری، دھواں، جلنے کی بو یا کرنٹ؟ فوراً بتائیں، ہم فوری مدد کریں گے۔'], '💬 ہماری ٹیم سے بات کے لیے *agent* بھیجیں'),
  },

  // ----- Rating in the chat (the request itself is sent by the n8n "Rating Requests" workflow) -----
  rateHint: {
    en: card('⭐', 'Rate Our Service', starOptions('en'), '💬 Reply with a number from *1* to *5*'),
    roman: card('⭐', 'Service Ki Rating Dein', starOptions('roman'), '💬 *1* se *5* tak koi number bhejein'),
    ur: card('⭐', 'سروس کی ریٹنگ دیں', starOptions('ur'), '💬 *1* سے *5* تک کوئی نمبر بھیجیں'),
  },
  rateSaved: {
    en: (stars, job) => card('🎉', 'Thank You!', [starRow('en', 'Your rating', stars), row('🔧', 'Job', job)], BRAND.en),
    roman: (stars, job) => card('🎉', 'Shukriya!', [starRow('roman', 'Aap ki rating', stars), row('🔧', 'Kaam', job)], BRAND.roman),
    ur: (stars, job) => card('🎉', 'شکریہ!', [starRow('ur', 'آپ کی ریٹنگ', stars), row('🔧', 'کام', job)], BRAND.ur),
  },
  rateSorry: {
    en: (stars, job) => card('🙏', 'Thank You for Telling Us', [starRow('en', 'Your rating', stars), row('🔧', 'Job', job), '', '> We are sorry the service was not good. Our team has been informed and will contact you.'], BRAND.en),
    roman: (stars, job) => card('🙏', 'Batane Ka Shukriya', [starRow('roman', 'Aap ki rating', stars), row('🔧', 'Kaam', job), '', '> Humein afsos hai ke service achi nahi rahi. Hamari team ko ittila de di gayi hai aur woh aap se rabta karegi.'], BRAND.roman),
    ur: (stars, job) => card('🙏', 'بتانے کا شکریہ', [starRow('ur', 'آپ کی ریٹنگ', stars), row('🔧', 'کام', job), '', '> ہمیں افسوس ہے کہ سروس اچھی نہیں رہی۔ ہماری ٹیم کو اطلاع دے دی گئی ہے اور وہ آپ سے رابطہ کرے گی۔'], BRAND.ur),
  },
  rateReviewAsk: {
    en: '💬 Add a short review in a few words, or reply *skip*',
    roman: '💬 Chand alfaaz mein review likhein, ya *skip* bhejein',
    ur: '💬 چند الفاظ میں رائے لکھیں، یا *skip* بھیجیں',
  },
  rateReviewAskLow: {
    en: '💬 Tell us in a few words what went wrong, or reply *skip*',
    roman: '💬 Chand alfaaz mein batayein ke kya masla hua, ya *skip* bhejein',
    ur: '💬 چند الفاظ میں بتائیں کہ کیا مسئلہ ہوا، یا *skip* بھیجیں',
  },
  rateDone: {
    en: card('✅', 'Review Saved', 'Thank you for helping us improve! 💚', BRAND.en),
    roman: card('✅', 'Review Save Ho Gaya', 'Behtari mein madad ka shukriya! 💚', BRAND.roman),
    ur: card('✅', 'رائے محفوظ ہو گئی', 'بہتری میں مدد کا شکریہ! 💚', BRAND.ur),
  },
  rateSkipped: {
    en: card('✅', 'Rating Saved', 'No problem, your rating is saved without a review. Thank you! 💚', BRAND.en),
    roman: card('✅', 'Rating Save Ho Gayi', 'Koi baat nahi, aap ki rating review ke baghair save hai. Shukriya! 💚', BRAND.roman),
    ur: card('✅', 'ریٹنگ محفوظ ہو گئی', 'کوئی بات نہیں، آپ کی ریٹنگ رائے کے بغیر محفوظ ہے۔ شکریہ! 💚', BRAND.ur),
  },
  rateSafety: {
    en: '> ⚠️ Is your system unsafe right now? Keep it switched off, do not touch it, and reply *agent* so our team contacts you.',
    roman: '> ⚠️ Kya system is waqt ghair mehfooz hai? Usay band rakhein, haath na lagayein, aur *agent* bhejein taake hamari team aap se rabta kare.',
    ur: '> ⚠️ کیا سسٹم اس وقت غیر محفوظ ہے؟ اسے بند رکھیں، ہاتھ نہ لگائیں، اور *agent* بھیجیں تاکہ ہماری ٹیم آپ سے رابطہ کرے۔',
  },
  rateAlready: {
    en: card('⭐', 'Already Rated', 'You have already rated this job. Thank you! 💚', BRAND.en),
    roman: card('⭐', 'Rating Pehle Se Hai', 'Aap is kaam ki rating pehle de chuke hain. Shukriya! 💚', BRAND.roman),
    ur: card('⭐', 'ریٹنگ پہلے سے موجود ہے', 'آپ اس کام کی ریٹنگ پہلے دے چکے ہیں۔ شکریہ! 💚', BRAND.ur),
  },

  // ----- STOP / START, limits, files and location pins -----
  optOut: {
    en: card('🔕', 'Messages Turned Off', 'You will no longer get SolarCare WhatsApp messages.', '💬 Reply *START* to turn them back on'),
    roman: card('🔕', 'Messages Band Ho Gaye', 'Ab aap ko SolarCare ke WhatsApp messages nahi aayenge.', '💬 Dobara shuru karne ke liye *START* bhejein'),
    ur: card('🔕', 'پیغامات بند ہو گئے', 'اب آپ کو سولر کیئر کے واٹس ایپ پیغامات نہیں آئیں گے۔', '💬 دوبارہ شروع کرنے کے لیے *START* بھیجیں'),
  },
  optIn: {
    en: card('🔔', 'Messages Turned On', 'Welcome back! 👋 You will get SolarCare WhatsApp messages again.', '💬 Reply *STOP* to turn them off'),
    roman: card('🔔', 'Messages Shuru Ho Gaye', 'Khush aamdeed! 👋 SolarCare ke WhatsApp messages dobara shuru ho gaye hain.', '💬 Band karne ke liye *STOP* bhejein'),
    ur: card('🔔', 'پیغامات شروع ہو گئے', 'خوش آمدید! 👋 سولر کیئر کے واٹس ایپ پیغامات دوبارہ شروع ہو گئے ہیں۔', '💬 بند کرنے کے لیے *STOP* بھیجیں'),
  },
  rateLimited: {
    en: (support) => card('⏳', 'Short Pause', ['You have sent many messages in the last hour, so I will pause my replies for a while.', ...(support ? ['', row('📞', 'Urgent help', `+${support}`)] : [])], BRAND.en),
    roman: (support) => card('⏳', 'Thora Waqfa', ['Aap ne pichle ek ghante mein bohat messages bheje hain, is liye main kuch dair jawab nahi dunga.', ...(support ? ['', row('📞', 'Fori madad', `+${support}`)] : [])], BRAND.roman),
    ur: (support) => card('⏳', 'تھوڑا وقفہ', ['آپ نے پچھلے ایک گھنٹے میں بہت پیغامات بھیجے ہیں، اس لیے میں کچھ دیر جواب نہیں دوں گا۔', ...(support ? ['', row('📞', 'فوری مدد', `+${support}`)] : [])], BRAND.ur),
  },
  locationThanks: {
    en: (tech, ref) => card('📍', 'Location Received', ['Thank you! We sent it to your technician.', '', row('👷', 'Technician', tech), row('🎫', 'Job', ref)], BRAND.en),
    roman: (tech, ref) => card('📍', 'Location Mil Gayi', ['Shukriya! Humne yeh aap ke technician ko bhej di hai.', '', row('👷', 'Technician', tech), row('🎫', 'Kaam', ref)], BRAND.roman),
    ur: (tech, ref) => card('📍', 'لوکیشن مل گئی', ['شکریہ! ہم نے یہ آپ کے ٹیکنیشن کو بھیج دی ہے۔', '', row('👷', 'ٹیکنیشن', tech), row('🎫', 'کام', ref)], BRAND.ur),
  },
  locationNotNeeded: {
    en: card('📍', 'Location Received', ['Thank you! No visit needs it right now.', '', '> We will ask for it shortly before your next visit.'], BRAND.en),
    roman: card('📍', 'Location Mil Gayi', ['Shukriya! Is waqt kisi visit ko is ki zaroorat nahi.', '', '> Agli visit se pehle hum dobara poochenge.'], BRAND.roman),
    ur: card('📍', 'لوکیشن مل گئی', ['شکریہ! اس وقت کسی وزٹ کو اس کی ضرورت نہیں۔', '', '> اگلے وزٹ سے پہلے ہم دوبارہ پوچھیں گے۔'], BRAND.ur),
  },
  // To the technician: the customer's pin as coordinates, which can be pasted into Google Maps.
  locationForward: {
    en: (p) => card('📍', 'Customer Location', [row('🎫', 'Job', p.reference), row('👤', 'Customer', p.customer), row('📞', 'Phone', `+${p.phone}`), row('🧭', 'Coordinates', p.coordinates), ...(p.place ? [row('🏠', 'Place', p.place)] : []), ...(p.address ? [row('📍', 'Address', p.address)] : []), '', '> Paste the coordinates into Google Maps, or open the job on the SolarCare website under *My Jobs*.'], BRAND.en),
    roman: (p) => card('📍', 'Customer Ki Location', [row('🎫', 'Kaam', p.reference), row('👤', 'Customer', p.customer), row('📞', 'Phone', `+${p.phone}`), row('🧭', 'Coordinates', p.coordinates), ...(p.place ? [row('🏠', 'Jagah', p.place)] : []), ...(p.address ? [row('📍', 'Address', p.address)] : []), '', '> Coordinates Google Maps mein paste karein, ya SolarCare website par *My Jobs* mein job kholein.'], BRAND.roman),
    ur: (p) => card('📍', 'کسٹمر کی لوکیشن', [row('🎫', 'کام', p.reference), row('👤', 'کسٹمر', p.customer), row('📞', 'فون', `+${p.phone}`), row('🧭', 'کوآرڈینیٹس', p.coordinates), ...(p.place ? [row('🏠', 'جگہ', p.place)] : []), ...(p.address ? [row('📍', 'پتہ', p.address)] : []), '', '> کوآرڈینیٹس گوگل میپس میں پیسٹ کریں، یا سولر کیئر ویب سائٹ پر *My Jobs* میں کام کھولیں۔'], BRAND.ur),
  },
  media: {
    en: card('📎', 'File Received', ['Thank you! I can only read text.', '', '> Photos can be added to a ticket on the SolarCare website under *Support Tickets*.'], '💬 Please describe the problem in a few words'),
    roman: card('📎', 'File Mil Gayi', ['Shukriya! Main sirf text parh sakta hoon.', '', '> Photos SolarCare website par *Support Tickets* mein ticket ke sath laga sakte hain.'], '💬 Masla chand alfaaz mein likh dein'),
    ur: card('📎', 'فائل مل گئی', ['شکریہ! میں صرف تحریر پڑھ سکتا ہوں۔', '', '> تصاویر سولر کیئر ویب سائٹ پر *Support Tickets* میں ٹکٹ کے ساتھ لگا سکتے ہیں۔'], '💬 مسئلہ چند الفاظ میں لکھ دیں'),
  },

  // ----- Answers to a booked visit ("1" / "2") -----
  visitConfirmed: {
    en: (ref, when, tech) => card('✅', 'Visit Confirmed!', [...visitRows('en', ref, when, tech), '', '> Thank you! See you then.'], BRAND.en),
    roman: (ref, when, tech) => card('✅', 'Visit Confirm Ho Gayi!', [...visitRows('roman', ref, when, tech), '', '> Shukriya! Phir milte hain.'], BRAND.roman),
    ur: (ref, when, tech) => card('✅', 'وزٹ کنفرم ہو گیا!', [...visitRows('ur', ref, when, tech), '', '> شکریہ! پھر ملتے ہیں۔'], BRAND.ur),
  },
  visitChange: {
    en: (ref) => card('🔄', 'New Time Requested', [row('🎫', 'Ticket', ref), '', 'Our team will find another time and send it to you.'], '💬 Reply with the days and times that suit you'),
    roman: (ref) => card('🔄', 'Naye Waqt Ki Request', [row('🎫', 'Ticket', ref), '', 'Hamari team naya waqt dhoond kar aap ko bhej degi.'], '💬 Apna munasib din aur waqt likh kar bhejein'),
    ur: (ref) => card('🔄', 'نئے وقت کی درخواست', [row('🎫', 'ٹکٹ', ref), '', 'ہماری ٹیم نیا وقت تلاش کر کے آپ کو بھیج دے گی۔'], '💬 اپنا مناسب دن اور وقت لکھ کر بھیجیں'),
  },
  // visits: [{ ticketId, when }]
  otherVisits: {
    en: (visits) => `📅 Also waiting for your answer:\n${visits.map((v) => `🎫 *${v.ticketId}* · ${pkShortDate(v.when)}, ${pkClock(v.when)}`).join('\n')}`,
    roman: (visits) => `📅 In visits ka jawab bhi baqi hai:\n${visits.map((v) => `🎫 *${v.ticketId}* · ${pkShortDate(v.when)}, ${pkClock(v.when)}`).join('\n')}`,
    ur: (visits) => `📅 ان وزٹ کا جواب بھی باقی ہے:\n${visits.map((v) => `🎫 *${v.ticketId}* · ${pkShortDate(v.when)}, ${pkClock(v.when)}`).join('\n')}`,
  },
  nextVisitAnswer: {
    en: '💬 Reply *1* to confirm the next visit or *2* for another time',
    roman: '💬 Agli visit confirm karne ke liye *1*, doosre waqt ke liye *2* bhejein',
    ur: '💬 اگلا وزٹ کنفرم کرنے کے لیے *1*، دوسرے وقت کے لیے *2* بھیجیں',
  },

  // ----- Handoff to the support team -----
  handoff: {
    en: supportCard('en', 'Sure! 🤝 I am passing you to our support team.'),
    roman: supportCard('roman', 'Theek hai! 🤝 Main aap ko hamari support team ke hawale kar raha hoon.'),
    ur: supportCard('ur', 'ٹھیک ہے! 🤝 میں آپ کو ہماری سپورٹ ٹیم کے حوالے کر رہا ہوں۔'),
  },
  ticketCreated: {
    en: (id, order) => [row('🎫', 'Support ticket', id), ...(order ? [row('📦', 'Order', order)] : [])].join('\n'),
    roman: (id, order) => [row('🎫', 'Support ticket', id), ...(order ? [row('📦', 'Order', order)] : [])].join('\n'),
    ur: (id, order) => [row('🎫', 'سپورٹ ٹکٹ', id), ...(order ? [row('📦', 'آرڈر', order)] : [])].join('\n'),
  },
  ticketExisting: {
    en: (id) => `${row('🎫', 'Support ticket', id)}\n\n> This ticket is already open. We have alerted our team again.`,
    roman: (id) => `${row('🎫', 'Support ticket', id)}\n\n> Yeh ticket pehle se khula hai. Humne apni team ko dobara alert kar diya hai.`,
    ur: (id) => `${row('🎫', 'سپورٹ ٹکٹ', id)}\n\n> یہ ٹکٹ پہلے سے کھلا ہے۔ ہم نے اپنی ٹیم کو دوبارہ آگاہ کر دیا ہے۔`,
  },
  visitBooked: {
    en: (when, tech) => ['🔧 *A technician visit is booked:*', ...visitRows('en', '', when, tech)].join('\n'),
    roman: (when, tech) => ['🔧 *Technician visit book ho gayi hai:*', ...visitRows('roman', '', when, tech)].join('\n'),
    ur: (when, tech) => ['🔧 *ٹیکنیشن وزٹ بک ہو گیا ہے:*', ...visitRows('ur', '', when, tech)].join('\n'),
  },
  nextSteps: {
    en: (safety) => `${safety ? '> ⚠️ Until a technician has checked it, keep the system switched off and do not touch it.\n' : ''}> Our team will contact you soon.\n\n🌐 Follow it on the SolarCare website under *Support Tickets*`,
    roman: (safety) => `${safety ? '> ⚠️ Jab tak technician check na kar le, system band rakhein aur usay haath na lagayein.\n' : ''}> Hamari team jald aap se rabta karegi.\n\n🌐 SolarCare website par *Support Tickets* mein dekhein`,
    ur: (safety) => `${safety ? '> ⚠️ جب تک ٹیکنیشن چیک نہ کر لے، سسٹم بند رکھیں اور اسے ہاتھ نہ لگائیں۔\n' : ''}> ہماری ٹیم جلد آپ سے رابطہ کرے گی۔\n\n🌐 سولر کیئر ویب سائٹ پر *Support Tickets* میں دیکھیں`,
  },
  noOrderForTicket: {
    en: (support) => supportCard('en', ['I could not find an order to open a support ticket for.', ...(support ? ['', row('📞', 'Call our team', `+${support}`)] : [])]),
    roman: (support) => supportCard('roman', ['Mujhe ticket kholne ke liye koi order nahi mila.', ...(support ? ['', row('📞', 'Hamari team', `+${support}`)] : [])]),
    ur: (support) => supportCard('ur', ['مجھے ٹکٹ کھولنے کے لیے کوئی آرڈر نہیں ملا۔', ...(support ? ['', row('📞', 'ہماری ٹیم', `+${support}`)] : [])]),
  },
  guestSupport: {
    en: (support) => (support ? supportCard('en', ['For urgent help, please contact our team:', '', row('📞', 'Phone', `+${support}`)]) : ''),
    roman: (support) => (support ? supportCard('roman', ['Fori madad ke liye hamari team se rabta karein:', '', row('📞', 'Phone', `+${support}`)]) : ''),
    ur: (support) => (support ? supportCard('ur', ['فوری مدد کے لیے ہماری ٹیم سے رابطہ کریں:', '', row('📞', 'فون', `+${support}`)]) : ''),
  },
  guestInvite: {
    en: '> 👤 To see your orders, payments and warranty here, register on the SolarCare website with this WhatsApp number.',
    roman: '> 👤 Apne orders, payments aur warranty yahan dekhne ke liye isi WhatsApp number se SolarCare website par register karein.',
    ur: '> 👤 اپنے آرڈر، ادائیگیاں اور وارنٹی یہاں دیکھنے کے لیے اسی واٹس ایپ نمبر سے سولر کیئر ویب سائٹ پر رجسٹر کریں۔',
  },

  // ----- Names of the flows inside other sentences -----
  flowBooking: { en: 'your technician booking', roman: 'Aap ki technician booking', ur: 'آپ کی ٹیکنیشن بکنگ' },
  flowRating: { en: 'your rating', roman: 'Aap ki rating', ur: 'آپ کی ریٹنگ' },
};

// The text for `key` in the chat's language (functions are called with the given values).
export function say(lang, key, ...args) {
  const entry = TEXTS[key];
  if (!entry) throw new Error(`Unknown WhatsApp text: ${key}`);
  const text = entry[lang] || entry.en;
  return typeof text === 'function' ? text(...args) : text;
}

/**
 * Joins the texts of one reply into one message. Parts go into the message next to them, a "💬"
 * part becomes its reply hint, and a second whole message becomes a section under a divider, so
 * there is always one title and one footer. Parts alone get the general SolarCare AI title.
 */
export function joinCards(lang, texts) {
  const brand = BRAND[lang] || BRAND.en;
  const sections = [];
  const before = [];
  let footer = '';
  for (const text of texts.filter(Boolean)) {
    const pieces = text.split(`\n${DIVIDER}\n`);
    if (pieces.length > 1) {
      const last = pieces.pop();
      if (last !== brand) footer = last;
      const [title, ...body] = pieces;
      sections.push({ title, body: [...before.splice(0), body.join(`\n${DIVIDER}\n`)] });
    } else if (text.startsWith('💬 ')) footer = text;
    else (sections.at(-1)?.body || before).push(text);
  }
  if (!sections.length) {
    if (!before.length && !footer) return '';
    sections.push({ title: lang === 'ur' ? '☀️ *سولر کیئر AI*' : '☀️ *SolarCare AI*', body: before.length ? before : [footer] });
    if (!before.length) footer = '';
  }
  return [...sections.map((s) => `${s.title}\n${DIVIDER}\n${s.body.filter(Boolean).join('\n\n')}`), footer || brand].join(`\n${DIVIDER}\n`);
}

// Web addresses, with or without https:// (the domain of an email address does not count).
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s*]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|net|org|pk|tech|app|io)\b(?:\/[^\s*]*)?/gi;

/**
 * Text without links: our own site becomes "the SolarCare website", any other address is removed.
 * The n8n "Send WhatsApp" workflow applies the same rule to every message as a last check.
 */
export function withoutLinks(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.|\/)[^)]*\)/gi, '$1')
    .replace(URL_PATTERN, (url) => (/solarcare/i.test(url) ? 'the SolarCare website' : '') + (/[.,;:!?)\]،۔]+$/.exec(url)?.[0] || ''))
    .replace(/(\S)[ \t]{2,}/g, '$1 ')
    .trim();
}

// An AI answer as WhatsApp text: no links, WhatsApp bold and bullets instead of Markdown, 12-hour
// times, and no title, divider or footer copied from earlier messages (assistantAnswer adds them).
export function formatAnswer(text) {
  return withoutLinks(text)
    .replace(/^🤖 \*[^*\n]+\*\s*/u, '')
    .replace(/^(?:━+|💬 .*|_(?:menu ·|SolarCare AI ·|سولر کیئر AI ·).*)$/gmu, '')
    .replace(/^#{1,6}\s+(.+)$/gm, (_, title) => `*${title.replace(/\*/g, '')}*`)
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ')
    .replace(/\b([01]\d|2[0-3]):([0-5]\d)\b(?!:|\s*[ap]\.?m)/gi, (_, h, m) => `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
