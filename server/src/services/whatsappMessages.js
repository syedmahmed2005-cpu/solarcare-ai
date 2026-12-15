// WhatsApp flow texts (WhatsApp module): every fixed message of the menu and the step-by-step
// flows, in English and Roman Urdu. Urdu-script chats get the Roman Urdu text. Texts are plain
// WhatsApp text with numbered choices, because WAHA buttons and list messages are not reliable.

// Flow prompts exist in two languages; an Urdu-script chat ('ur') uses Roman Urdu.
export const flowLanguage = (lang) => (lang === 'en' ? 'en' : 'roman');

// 1912105 -> "1,912,105".
const money = (amount) => Math.round(amount).toLocaleString('en-PK');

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

  // ----- Option 1: orders are placed on the website -----
  orderOnWebsite: {
    en: (link) => `You can get your estimate and place the order here: ${link}`,
    roman: (link) => `Apna estimate aur order yahan se karein: ${link}`,
  },
  bookingOnWebsite: {
    en: (link) => `You can report the problem and book a technician here: ${link}`,
    roman: (link) => `Masla report karne aur technician book karne ke liye: ${link}`,
  },

  // ----- Option 2: book a technician -----
  bookCategory: {
    en: [
      "Let's book a technician. What kind of problem is it?",
      '1. No power',
      '2. Low output',
      '3. Inverter error',
      '4. Panel damage',
      '5. Wiring / electrical',
      '6. Other / maintenance (cleaning, check-up)',
      '',
      'Reply with a number, or describe the problem in a sentence.',
    ].join('\n'),
    roman: [
      'Technician book karte hain. Masla kis qisam ka hai?',
      '1. Bijli nahi aa rahi (no power)',
      '2. Units kam ban rahe hain (low output)',
      '3. Inverter error',
      '4. Panel damage',
      '5. Wiring / electrical',
      '6. Kuch aur / maintenance (safai, check-up)',
      '',
      'Number bhejein, ya masla ek jumlay mein likh dein.',
    ].join('\n'),
  },
  bookCategoryHint: {
    en: 'Please reply with a number from 1 to 6, or describe the problem in a sentence.',
    roman: '1 se 6 tak number bhejein, ya masla ek jumlay mein likh dein.',
  },
  bookIssue: {
    en: 'Please describe the problem in a few words: what happens, and since when?',
    roman: 'Masla chand alfaaz mein likhein: kya ho raha hai aur kab se?',
  },
  bookIssueHint: {
    en: 'Please write a little more about the problem (at least a few words).',
    roman: 'Maslay ke baare mein thora aur likhein (kam az kam chand alfaaz).',
  },
  bookUrgent: {
    en: 'This may be a safety risk. Keep everyone away from the system and do not touch the panels, inverter, battery or wires. If there is smoke or fire, leave the area and call Rescue 1122. We will book the earliest technician visit.',
    roman: 'Yeh safety ka masla ho sakta hai. Sab ko system se door rakhein aur panels, inverter, battery ya wires ko haath na lagayein. Dhuwan ya aag ho to wahan se hat jayein aur Rescue 1122 ko call karein. Hum sab se pehli technician visit book karenge.',
  },
  bookSafetyAdvice: {
    en: 'Safety: keep everyone away from the system and do not touch the panels, inverter, battery or wires until the technician has checked it. If there is smoke or fire, leave the area and call Rescue 1122.',
    roman: 'Safety: jab tak technician check na kar le, sab ko system se door rakhein aur panels, inverter, battery ya wires ko haath na lagayein. Dhuwan ya aag ho to wahan se hat jayein aur Rescue 1122 ko call karein.',
  },
  bookSystem: {
    en: (systems) => ['Which system is this about?', ...systems.map((s, i) => `${i + 1}. ${s}`), `${systems.length + 1}. Another system (not installed by SolarCare)`].join('\n'),
    roman: (systems) => ['Yeh kis system ke baare mein hai?', ...systems.map((s, i) => `${i + 1}. ${s}`), `${systems.length + 1}. Koi aur system (jo SolarCare ne install nahi kiya)`].join('\n'),
  },
  bookChoiceHint: {
    en: (max) => `Please reply with a number from 1 to ${max}.`,
    roman: (max) => `1 se ${max} tak number bhejein.`,
  },
  bookName: {
    en: 'May I have your full name?',
    roman: 'Aap ka poora naam kya hai?',
  },
  bookNameHint: {
    en: 'Please send your name in letters, for example: Ahmed Khan.',
    roman: 'Apna naam huroof mein bhejein, maslan: Ahmed Khan.',
  },
  bookAddress: {
    en: (saved) => (saved
      ? `Where should the technician come?\n1. Use my saved address: ${saved}\nOr type another address (house number and street).`
      : 'Where should the technician come? Please send the house number and street.'),
    roman: (saved) => (saved
      ? `Technician kahan aaye?\n1. Mera saved address: ${saved}\nYa doosra address likhein (ghar ka number aur street).`
      : 'Technician kahan aaye? Ghar ka number aur street likh kar bhejein.'),
  },
  bookAddressHint: {
    en: 'Please send the house number and street, for example: House 12, Street 4, Block B.',
    roman: 'Ghar ka number aur street bhejein, maslan: House 12, Street 4, Block B.',
  },
  bookArea: {
    en: 'Which area of Lahore is it in? (for example Johar Town, DHA Phase 5)',
    roman: 'Yeh Lahore ke kis area mein hai? (maslan Johar Town, DHA Phase 5)',
  },
  bookAreaHint: {
    en: 'Please send the name of the area, for example: Johar Town.',
    roman: 'Area ka naam bhejein, maslan: Johar Town.',
  },
  bookDate: {
    en: (days) => ['Which day suits you for the visit?', ...days.map((d, i) => `${i + 1}. ${d}`), 'Or type another date, for example 15 Dec.'].join('\n'),
    roman: (days) => ['Visit ke liye kaun sa din theek hai?', ...days.map((d, i) => `${i + 1}. ${d}`), 'Ya koi aur tareekh likhein, maslan 15 Dec.'].join('\n'),
  },
  bookDateHint: {
    en: (problem, last) => ({
      early: 'Visits can be booked from tomorrow onwards. Please choose another day.',
      late: `Visits can be booked up to ${last}. Please choose an earlier day.`,
      unknown: 'I could not read that date. Reply 1, 2 or 3, or type a date such as 15 Dec or 15/12.',
    }[problem]),
    roman: (problem, last) => ({
      early: 'Visit kal ya us ke baad ke liye book ho sakti hai. Koi aur din chunein.',
      late: `Visit ${last} tak book ho sakti hai. Is se pehle ka din chunein.`,
      unknown: 'Yeh tareekh samajh nahi aayi. 1, 2 ya 3 bhejein, ya tareekh likhein jaise 15 Dec ya 15/12.',
    }[problem]),
  },
  bookWindow: {
    en: 'What time of day suits you?\n1. Morning (9 am to 12 noon)\n2. Afternoon (12 noon to 3 pm)\n3. Evening (3 pm to 6 pm)\n4. Any time',
    roman: 'Din ka kaun sa waqt theek hai?\n1. Subah (9 se 12 baje)\n2. Dopahar (12 se 3 baje)\n3. Shaam (3 se 6 baje)\n4. Koi bhi waqt',
  },
  windowName: {
    en: (key) => ({ morning: 'morning', afternoon: 'afternoon', evening: 'evening', any: 'any time' }[key]),
    roman: (key) => ({ morning: 'subah', afternoon: 'dopahar', evening: 'shaam', any: 'koi bhi waqt' }[key]),
  },
  bookEarliest: { en: 'Earliest available visit (safety)', roman: 'Sab se pehli visit (safety)' },
  bookOtherSystem: { en: 'Not installed by SolarCare', roman: 'SolarCare ka install kiya hua nahi' },
  // Exact wording approved by the business; kept in English in every chat.
  bookInspection: {
    en: 'Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
    roman: 'Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
  },
  bookSummary: {
    en: (s) => ['*Please check your booking*', `Problem: ${s.category}`, `Details: ${s.issue}`, `System: ${s.system}`, `Address: ${s.address}`, `Preferred time: ${s.when}`, ...(s.inspection ? ['', s.inspection] : []), '', 'Reply *confirm* to book, *back* to change an answer, or *cancel* to stop.'].join('\n'),
    roman: (s) => ['*Apni booking check kar lein*', `Masla: ${s.category}`, `Tafseel: ${s.issue}`, `System: ${s.system}`, `Address: ${s.address}`, `Pasandeeda waqt: ${s.when}`, ...(s.inspection ? ['', s.inspection] : []), '', 'Book karne ke liye *confirm*, jawab badalne ke liye *back*, ya rokne ke liye *cancel* bhejein.'].join('\n'),
  },
  bookConfirmHint: {
    en: 'Reply *confirm* to book the visit, *back* to change an answer, or *cancel* to stop.',
    roman: 'Visit book karne ke liye *confirm*, jawab badalne ke liye *back*, ya rokne ke liye *cancel* bhejein.',
  },
  bookSlots: {
    en: (wanted, slots) => [`Sorry, no technician is free on ${wanted}. The next free times are:`, ...slots.map((s, i) => `${i + 1}. ${s}`), `${slots.length + 1}. None of these suit me`, 'Reply with the number.'].join('\n'),
    roman: (wanted, slots) => [`Maazrat, ${wanted} ko koi technician free nahi hai. Agle free waqt yeh hain:`, ...slots.map((s, i) => `${i + 1}. ${s}`), `${slots.length + 1}. In mein se koi theek nahi`, 'Number bhejein.'].join('\n'),
  },
  bookSlotTaken: {
    en: 'That time has just been taken by another booking.',
    roman: 'Yeh waqt abhi kisi aur booking ne le liya hai.',
  },
  bookDone: {
    en: (ticketId, when, technician) => `Your technician visit is booked.\nTicket: ${ticketId}\nDate and time: ${when}\nTechnician: ${technician}\nThe technician will contact you before arriving.`,
    roman: (ticketId, when, technician) => `Aap ki technician visit book ho gayi hai.\nTicket: ${ticketId}\nTareekh aur waqt: ${when}\nTechnician: ${technician}\nTechnician aane se pehle aap se rabta karega.`,
  },
  bookExistingVisit: {
    en: (ticketId, when, technician) => `A technician visit is already booked for ticket ${ticketId}: ${when} with ${technician}.`,
    roman: (ticketId, when, technician) => `Ticket ${ticketId} ke liye technician visit pehle se book hai: ${when}, technician ${technician}.`,
  },
  bookAnswerVisit: {
    en: 'Reply 1 to confirm this time or 2 for another time.',
    roman: 'Yeh waqt confirm karne ke liye 1, doosre waqt ke liye 2 bhejein.',
  },
  bookExisting: {
    en: (ticketId) => `You already have an open ticket for this problem (${ticketId}), so we added your new report to it.`,
    roman: (ticketId) => `Is maslay ke liye aap ka ticket pehle se khula hai (${ticketId}), is liye nayi report usi mein shamil kar di gayi hai.`,
  },
  bookNoVisit: {
    en: (ticketId) => `Your request is saved as ticket ${ticketId}. Our team will contact you to arrange the visit time.`,
    roman: (ticketId) => `Aap ki request ticket ${ticketId} mein save ho gayi hai. Hamari team visit ka waqt tay karne ke liye aap se rabta karegi.`,
  },
  bookTrack: {
    en: (link) => `Follow the ticket here: ${link}`,
    roman: (link) => `Ticket yahan dekhein: ${link}`,
  },

  // ----- Overdue payment: no normal service ticket, but always an explanation -----
  walletBlocked: {
    en: (balance, link) => `I am sorry, I cannot open a service request right now because the due date of a payment on your SolarCare account has passed and PKR ${money(balance)} is still unpaid. Once it is paid, we will be happy to arrange the service. See and pay your balance here: ${link}\n\nIf there is any danger (sparks, smoke, burning smell or electric shock), tell me right away and we will help at once. To talk to our team, reply *agent*.`,
    roman: (balance, link) => `Maazrat, main abhi service request nahi khol sakta kyun ke aap ki SolarCare payment ki due date guzar chuki hai aur PKR ${money(balance)} abhi baqi hai. Adaigi ke baad hum khushi se service ka intezam karenge. Apna balance yahan dekhein aur ada karein: ${link}\n\nAgar koi khatra hai (chingari, dhuwan, jalne ki boo ya current lagna) to foran batayein, hum fori madad karenge. Hamari team se baat ke liye *agent* bhejein.`,
    ur: (balance, link) => `معذرت، میں ابھی سروس کی درخواست نہیں کھول سکتا کیونکہ آپ کی سولر کیئر ادائیگی کی آخری تاریخ گزر چکی ہے اور PKR ${money(balance)} ابھی باقی ہے۔ ادائیگی کے بعد ہم خوشی سے سروس کا انتظام کریں گے۔ اپنا بیلنس یہاں دیکھیں اور ادا کریں: ${link}\n\nاگر کوئی خطرہ ہے (چنگاری، دھواں، جلنے کی بو یا کرنٹ لگنا) تو فوراً بتائیں، ہم فوری مدد کریں گے۔ ہماری ٹیم سے بات کے لیے *agent* بھیجیں۔`,
  },

  // ----- Rating in the chat (the request itself is sent by the n8n "Rating Requests" workflow) -----
  rateHint: {
    en: 'Please reply with a number from 1 (poor) to 5 (excellent) to rate the service.',
    roman: 'Service ki rating ke liye 1 (kharab) se 5 (behtareen) tak koi number bhejein.',
  },
  rateSaved: {
    en: (stars, job) => `Thank you! Your rating of ${stars} out of 5 is saved (${job}).`,
    roman: (stars, job) => `Shukriya! Aap ki rating 5 mein se ${stars} save ho gayi hai (${job}).`,
  },
  rateSorry: {
    en: (stars, job) => `Thank you for telling us. Your rating of ${stars} out of 5 is saved (${job}). We are sorry the service was not good; our team has been informed and will contact you.`,
    roman: (stars, job) => `Batane ka shukriya. Aap ki rating 5 mein se ${stars} save ho gayi hai (${job}). Humein afsos hai ke service achi nahi rahi; hamari team ko ittila de di gayi hai aur woh aap se rabta karegi.`,
  },
  rateReviewAsk: {
    en: 'Would you like to add a short review? Write a few words, or reply *skip*.',
    roman: 'Kya aap chand alfaaz mein review dena chahenge? Likh kar bhejein, ya *skip* bhejein.',
  },
  rateReviewAskLow: {
    en: 'Please tell us in a few words what went wrong, or reply *skip*.',
    roman: 'Baraye meherbani chand alfaaz mein batayein ke kya masla hua, ya *skip* bhejein.',
  },
  rateDone: {
    en: 'Your review is saved. Thank you for helping us improve!',
    roman: 'Aap ka review save ho gaya hai. Behtari mein madad ka shukriya!',
  },
  rateSkipped: {
    en: 'No problem. Your rating is saved without a review. Thank you!',
    roman: 'Koi baat nahi. Aap ki rating review ke baghair save hai. Shukriya!',
  },
  rateSafety: {
    en: 'If your system is unsafe right now, keep it switched off, do not touch it, and reply *agent* so our team contacts you.',
    roman: 'Agar system is waqt ghair mehfooz hai to usay band rakhein, haath na lagayein, aur *agent* bhejein taake hamari team aap se rabta kare.',
  },
  rateAlready: {
    en: 'You have already rated this job. Thank you!',
    roman: 'Aap is kaam ki rating pehle de chuke hain. Shukriya!',
  },

  // ----- Names of the flows inside other sentences -----
  flowBooking: { en: 'your technician booking', roman: 'aap ki technician booking' },
  flowRating: { en: 'your rating', roman: 'aap ki rating' },
};

// The text for `key` in the chat's language (functions are called with the given values). A text with
// its own Urdu version uses it; the others fall back to Roman Urdu.
export function say(lang, key, ...args) {
  const entry = TEXTS[key];
  if (!entry) throw new Error(`Unknown WhatsApp text: ${key}`);
  const text = entry[lang] || entry[flowLanguage(lang)];
  return typeof text === 'function' ? text(...args) : text;
}
