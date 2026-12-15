// WhatsApp texts (WhatsApp module): every fixed message the backend writes, in English, Roman Urdu
// and Urdu. House style: one emoji + *bold title*, a blank line, then short lines with numbered
// choices. No links: the website is named, orders and tickets are given by number.
// (Notifications sent by n8n follow the same style in automation/n8n-workflows.)

// 1912105 -> "1,912,105".
const money = (amount) => Math.round(amount).toLocaleString('en-PK');

// Title line of a message: emoji + bold title + blank line.
const head = (emoji, title) => `${emoji} *${title}*\n\n`;

// Numbered choices, one per line.
const numbered = (items) => items.map((item, i) => `${i + 1}. ${item}`).join('\n');

// Title lines shared by several messages.
const BOOKING = {
  en: head('🔧', 'Technician Booking'),
  roman: head('🔧', 'Technician Booking'),
  ur: head('🔧', 'ٹیکنیشن بکنگ'),
};
const CHECK = {
  en: head('✏️', 'Please Check Your Reply'),
  roman: head('✏️', 'Apna Jawab Check Karein'),
  ur: head('✏️', 'اپنا جواب چیک کریں'),
};
const SUPPORT = {
  en: head('📞', 'SolarCare Support'),
  roman: head('📞', 'SolarCare Support'),
  ur: head('📞', 'سولر کیئر سپورٹ'),
};
const ASSISTANT = {
  en: head('🤖', 'SolarCare Assistant'),
  roman: head('🤖', 'SolarCare Assistant'),
  ur: head('🤖', 'سولر کیئر اسسٹنٹ'),
};
const SAFETY = {
  en: head('⚠️', 'Safety First'),
  roman: head('⚠️', 'Pehle Safety'),
  ur: head('⚠️', 'پہلے حفاظت'),
};

export const TEXTS = {
  // ----- Main menu and global commands -----
  welcome: {
    en: (name) => `${head('👋', 'Welcome to SolarCare')}Assalam-o-Alaikum${name ? ` ${name}` : ''}! How can we help you today?`,
    roman: (name) => `${head('👋', 'SolarCare Mein Khush Aamdeed')}Assalam-o-Alaikum${name ? ` ${name}` : ''}! Hum aap ki kya madad kar sakte hain?`,
    ur: (name) => `${head('👋', 'سولر کیئر میں خوش آمدید')}السلام علیکم${name ? ` ${name}` : ''}! ہم آپ کی کیا مدد کر سکتے ہیں؟`,
  },
  menu: {
    en: `${head('☀️', 'SolarCare Menu')}${numbered(['Place an order (get your solar estimate)', 'Book a technician', 'Ask the AI assistant'])}\n\nReply with 1, 2 or 3.\n\nAt any time: *menu*, *back*, *cancel*, or *agent* to reach our team.`,
    roman: `${head('☀️', 'SolarCare Menu')}${numbered(['Order karein (solar estimate lein)', 'Technician book karein', 'AI assistant se sawal poochein'])}\n\n1, 2 ya 3 likh kar bhejein.\n\nKisi bhi waqt: *menu*, *back*, *cancel*, ya hamari team se baat ke liye *agent*.`,
    ur: `${head('☀️', 'سولر کیئر مینو')}${numbered(['آرڈر کریں (سولر تخمینہ لیں)', 'ٹیکنیشن بک کریں', 'اے آئی اسسٹنٹ سے سوال پوچھیں'])}\n\n1، 2 یا 3 لکھ کر بھیجیں۔\n\nکسی بھی وقت: *menu*، *back*، *cancel*، یا ہماری ٹیم سے بات کے لیے *agent*۔`,
  },
  menuHint: {
    en: '☀️ Reply *menu* to place an order, book a technician or see all options.',
    roman: '☀️ Order, technician booking aur baqi options ke liye *menu* likh kar bhejein.',
    ur: '☀️ آرڈر، ٹیکنیشن بکنگ اور باقی آپشنز کے لیے *menu* لکھ کر بھیجیں۔',
  },
  cancelled: {
    en: (what) => `${head('❌', 'Cancelled')}We stopped ${what}. Nothing was saved.`,
    roman: (what) => `${head('❌', 'Cancel Ho Gaya')}${what} rok di gayi hai. Kuch save nahi hua.`,
    ur: (what) => `${head('❌', 'منسوخ ہو گیا')}${what} روک دی گئی ہے۔ کچھ محفوظ نہیں ہوا۔`,
  },
  restarted: {
    en: (what) => `🔄 Starting again: ${what}.`,
    roman: (what) => `🔄 Dobara shuru kar rahe hain: ${what}.`,
    ur: (what) => `🔄 دوبارہ شروع کر رہے ہیں: ${what}۔`,
  },
  firstStep: {
    en: `${head('↩️', 'First Step')}There is nothing to go back to. Reply *cancel* to stop.`,
    roman: `${head('↩️', 'Pehla Step')}Is se peeche kuch nahi. Rokne ke liye *cancel* bhejein.`,
    ur: `${head('↩️', 'پہلا مرحلہ')}اس سے پیچھے کچھ نہیں۔ روکنے کے لیے *cancel* بھیجیں۔`,
  },
  expired: {
    en: (what) => `${head('⏳', 'Request Closed')}We closed ${what} because it was not finished within 24 hours. Nothing was saved.`,
    roman: (what) => `${head('⏳', 'Request Band Ho Gayi')}${what} 24 ghante mein mukammal nahi hui, is liye band kar di gayi. Kuch save nahi hua.`,
    ur: (what) => `${head('⏳', 'درخواست بند ہو گئی')}${what} 24 گھنٹے میں مکمل نہیں ہوئی، اس لیے بند کر دی گئی۔ کچھ محفوظ نہیں ہوا۔`,
  },
  welcomeBack: {
    en: (what) => `👋 Welcome back! Let's continue ${what}. (Reply *cancel* to stop.)`,
    roman: (what) => `👋 Khush aamdeed! ${what} wahin se jari rakhte hain. (Rokne ke liye *cancel* bhejein.)`,
    ur: (what) => `👋 خوش آمدید! ${what} وہیں سے جاری رکھتے ہیں۔ (روکنے کے لیے *cancel* بھیجیں۔)`,
  },
  resume: {
    en: (what) => `➡️ To continue ${what}:`,
    roman: (what) => `➡️ ${what} jari rakhne ke liye:`,
    ur: (what) => `➡️ ${what} جاری رکھنے کے لیے:`,
  },
  imageNotExpected: {
    en: `${CHECK.en}A picture is not needed at this step.`,
    roman: `${CHECK.roman}Is step par tasveer ki zaroorat nahi hai.`,
    ur: `${CHECK.ur}اس مرحلے پر تصویر کی ضرورت نہیں ہے۔`,
  },
  textExpected: {
    en: `${CHECK.en}Please reply with text for this step.`,
    roman: `${CHECK.roman}Is step ke liye text mein jawab dein.`,
    ur: `${CHECK.ur}اس مرحلے کے لیے لکھ کر جواب دیں۔`,
  },

  // ----- Option 1: orders are placed on the website -----
  orderOnWebsite: {
    en: `${head('📦', 'Place an Order')}Visit the SolarCare website and open *Get Estimate*. You will see the right system and price for your home, and you can place the order there.\n\nReply *menu* to go back.`,
    roman: `${head('📦', 'Order Karein')}SolarCare website par *Get Estimate* kholein. Wahan aap ke ghar ke liye munasib system aur qeemat nazar aayegi, aur order bhi wahin se hoga.\n\nWapas jane ke liye *menu* bhejein.`,
    ur: `${head('📦', 'آرڈر کریں')}سولر کیئر ویب سائٹ پر *Get Estimate* کھولیں۔ وہاں آپ کے گھر کے لیے مناسب سسٹم اور قیمت نظر آئے گی، اور آرڈر بھی وہیں سے ہوگا۔\n\nواپس جانے کے لیے *menu* بھیجیں۔`,
  },
  bookingOnWebsite: {
    en: `${BOOKING.en}Please log in to the SolarCare website and open *Support Tickets* to report the problem and book a visit.`,
    roman: `${BOOKING.roman}SolarCare website par login kar ke *Support Tickets* kholein, masla report karein aur visit book karein.`,
    ur: `${BOOKING.ur}سولر کیئر ویب سائٹ پر لاگ اِن کر کے *Support Tickets* کھولیں، مسئلہ بتائیں اور وزٹ بک کریں۔`,
  },

  // ----- Option 3: AI assistant -----
  assistantStart: {
    en: `${ASSISTANT.en}Ask me about solar systems, your order, payment, warranty or a problem with your system.\n\nReply *menu* to go back.`,
    roman: `${ASSISTANT.roman}Solar system, apne order, payment, warranty ya system ke kisi maslay ke baare mein poochein.\n\nWapas jane ke liye *menu* bhejein.`,
    ur: `${ASSISTANT.ur}سولر سسٹم، اپنے آرڈر، ادائیگی، وارنٹی یا سسٹم کے کسی مسئلے کے بارے میں پوچھیں۔\n\nواپس جانے کے لیے *menu* بھیجیں۔`,
  },
  // The title line above the assistant's own answer.
  assistantAnswer: {
    en: (answer) => `${ASSISTANT.en}${answer}`,
    roman: (answer) => `${ASSISTANT.roman}${answer}`,
    ur: (answer) => `${ASSISTANT.ur}${answer}`,
  },
  // Fixed assistant answers (assistant.js names one of these in answer.fixedReply).
  assistantHazard: {
    en: `${SAFETY.en}This may be an electrical danger.\n\n• Keep everyone away from the system.\n• Do not touch the panels, wires, inverter, battery or breakers.\n• If there is fire, smoke or an electric shock, leave the area and call Rescue 1122.`,
    roman: `${SAFETY.roman}Yeh bijli ka khatra ho sakta hai.\n\n• Sab ko system se door rakhein.\n• Panels, wires, inverter, battery ya breakers ko haath na lagayein.\n• Aag, dhuwan ya current lagne par wahan se hat jayein aur Rescue 1122 ko call karein.`,
    ur: `${SAFETY.ur}یہ بجلی کا خطرہ ہو سکتا ہے۔\n\n• سب کو سسٹم سے دور رکھیں۔\n• پینل، تاروں، انورٹر، بیٹری یا بریکر کو ہاتھ نہ لگائیں۔\n• آگ، دھواں یا کرنٹ لگنے پر وہاں سے ہٹ جائیں اور ریسکیو 1122 کو کال کریں۔`,
  },
  assistantSecret: {
    en: `${head('🔒', 'Keep Your Details Safe')}Please do not share passwords, PINs, OTPs, your CNIC or full card and account numbers in this chat. If you already shared one, change it now.`,
    roman: `${head('🔒', 'Apni Maloomat Mehfooz Rakhein')}Is chat mein password, PIN, OTP, CNIC ya poora card aur account number na bhejein. Agar bhej diya hai to usay foran tabdeel kar lein.`,
    ur: `${head('🔒', 'اپنی معلومات محفوظ رکھیں')}اس چیٹ میں پاس ورڈ، PIN، OTP، شناختی کارڈ یا پورا کارڈ اور اکاؤنٹ نمبر نہ بھیجیں۔ اگر بھیج دیا ہے تو اسے فوراً تبدیل کر لیں۔`,
  },
  assistantPrivate: {
    en: `${ASSISTANT.en}I cannot share internal or private information. I can help with packages, estimates, orders, payments, warranties and safe troubleshooting.`,
    roman: `${ASSISTANT.roman}Main andaruni ya zaati maloomat nahi de sakta. Packages, estimate, orders, payments, warranty aur mehfooz troubleshooting mein madad kar sakta hoon.`,
    ur: `${ASSISTANT.ur}میں اندرونی یا نجی معلومات نہیں دے سکتا۔ پیکجز، تخمینہ، آرڈر، ادائیگی، وارنٹی اور محفوظ ٹربل شوٹنگ میں مدد کر سکتا ہوں۔`,
  },
  assistantGreeting: {
    en: `${ASSISTANT.en}Assalam-o-Alaikum! I can help with packages, estimates, orders, payments, warranties, support tickets and safe troubleshooting.\n\nWhat would you like to know?`,
    roman: `${ASSISTANT.roman}Assalam-o-Alaikum! Main packages, estimate, orders, payments, warranty, support tickets aur mehfooz troubleshooting mein madad kar sakta hoon.\n\nAap kya poochna chahte hain?`,
    ur: `${ASSISTANT.ur}السلام علیکم! میں پیکجز، تخمینہ، آرڈر، ادائیگی، وارنٹی، سپورٹ ٹکٹ اور محفوظ ٹربل شوٹنگ میں مدد کر سکتا ہوں۔\n\nآپ کیا پوچھنا چاہتے ہیں؟`,
  },
  assistantOutOfScope: {
    en: `${ASSISTANT.en}I can only help with SolarCare solar systems, packages, orders, payments, warranties, maintenance and support tickets.`,
    roman: `${ASSISTANT.roman}Main sirf SolarCare ke solar systems, packages, orders, payments, warranty, maintenance aur support tickets mein madad kar sakta hoon.`,
    ur: `${ASSISTANT.ur}میں صرف سولر کیئر کے سولر سسٹم، پیکجز، آرڈر، ادائیگی، وارنٹی، دیکھ بھال اور سپورٹ ٹکٹ میں مدد کر سکتا ہوں۔`,
  },
  assistantUnverified: {
    en: `${ASSISTANT.en}I could not find a verified answer to this just now. You can also ask it in different words.`,
    roman: `${ASSISTANT.roman}Mujhe abhi is ka tasdeeq shuda jawab nahi mila. Aap sawal doosre alfaaz mein bhi pooch sakte hain.`,
    ur: `${ASSISTANT.ur}مجھے ابھی اس کا تصدیق شدہ جواب نہیں ملا۔ آپ سوال دوسرے الفاظ میں بھی پوچھ سکتے ہیں۔`,
  },

  // ----- Option 2: book a technician -----
  bookCategory: {
    en: `${BOOKING.en}What kind of problem is it?\n\n${numbered(['No power', 'Low output', 'Inverter error', 'Panel damage', 'Wiring / electrical', 'Other / maintenance (cleaning, check-up)'])}\n\nReply with a number, or describe the problem in a sentence.`,
    roman: `${BOOKING.roman}Masla kis qisam ka hai?\n\n${numbered(['Bijli nahi aa rahi (no power)', 'Units kam ban rahe hain (low output)', 'Inverter error', 'Panel damage', 'Wiring / electrical', 'Kuch aur / maintenance (safai, check-up)'])}\n\nNumber bhejein, ya masla ek jumlay mein likh dein.`,
    ur: `${BOOKING.ur}مسئلہ کس قسم کا ہے؟\n\n${numbered(['بجلی نہیں آ رہی', 'یونٹ کم بن رہے ہیں', 'انورٹر میں خرابی', 'پینل کو نقصان', 'وائرنگ / بجلی کا مسئلہ', 'کچھ اور / دیکھ بھال (صفائی، چیک اپ)'])}\n\nنمبر بھیجیں، یا مسئلہ ایک جملے میں لکھ دیں۔`,
  },
  bookCategoryHint: {
    en: `${CHECK.en}Reply with a number from 1 to 6, or describe the problem in a sentence.`,
    roman: `${CHECK.roman}1 se 6 tak number bhejein, ya masla ek jumlay mein likh dein.`,
    ur: `${CHECK.ur}1 سے 6 تک نمبر بھیجیں، یا مسئلہ ایک جملے میں لکھ دیں۔`,
  },
  bookIssue: {
    en: `${BOOKING.en}Please describe the problem in a few words: what happens, and since when?`,
    roman: `${BOOKING.roman}Masla chand alfaaz mein likhein: kya ho raha hai aur kab se?`,
    ur: `${BOOKING.ur}مسئلہ چند الفاظ میں لکھیں: کیا ہو رہا ہے اور کب سے؟`,
  },
  bookIssueHint: {
    en: `${CHECK.en}Please write a little more about the problem (at least a few words).`,
    roman: `${CHECK.roman}Maslay ke baare mein thora aur likhein (kam az kam chand alfaaz).`,
    ur: `${CHECK.ur}مسئلے کے بارے میں تھوڑا اور لکھیں (کم از کم چند الفاظ)۔`,
  },
  bookUrgent: {
    en: `${SAFETY.en}Keep everyone away from the system and do not touch the panels, inverter, battery or wires. If there is smoke or fire, leave the area and call Rescue 1122.\n\nWe will book the earliest technician visit.`,
    roman: `${SAFETY.roman}Sab ko system se door rakhein aur panels, inverter, battery ya wires ko haath na lagayein. Dhuwan ya aag ho to wahan se hat jayein aur Rescue 1122 ko call karein.\n\nHum sab se pehli technician visit book karenge.`,
    ur: `${SAFETY.ur}سب کو سسٹم سے دور رکھیں اور پینل، انورٹر، بیٹری یا تاروں کو ہاتھ نہ لگائیں۔ دھواں یا آگ ہو تو وہاں سے ہٹ جائیں اور ریسکیو 1122 کو کال کریں۔\n\nہم سب سے پہلا ٹیکنیشن وزٹ بک کریں گے۔`,
  },
  bookSafetyAdvice: {
    en: `${SAFETY.en}Until the technician has checked it, keep everyone away from the system and do not touch the panels, inverter, battery or wires. If there is smoke or fire, leave the area and call Rescue 1122.`,
    roman: `${SAFETY.roman}Jab tak technician check na kar le, sab ko system se door rakhein aur panels, inverter, battery ya wires ko haath na lagayein. Dhuwan ya aag ho to wahan se hat jayein aur Rescue 1122 ko call karein.`,
    ur: `${SAFETY.ur}جب تک ٹیکنیشن چیک نہ کر لے، سب کو سسٹم سے دور رکھیں اور پینل، انورٹر، بیٹری یا تاروں کو ہاتھ نہ لگائیں۔ دھواں یا آگ ہو تو وہاں سے ہٹ جائیں اور ریسکیو 1122 کو کال کریں۔`,
  },
  bookSystem: {
    en: (systems) => `${BOOKING.en}Which system is this about?\n\n${numbered([...systems, 'Another system (not installed by SolarCare)'])}`,
    roman: (systems) => `${BOOKING.roman}Yeh kis system ke baare mein hai?\n\n${numbered([...systems, 'Koi aur system (jo SolarCare ne install nahi kiya)'])}`,
    ur: (systems) => `${BOOKING.ur}یہ کس سسٹم کے بارے میں ہے؟\n\n${numbered([...systems, 'کوئی اور سسٹم (جو سولر کیئر نے نہیں لگایا)'])}`,
  },
  bookChoiceHint: {
    en: (max) => `${CHECK.en}Reply with a number from 1 to ${max}.`,
    roman: (max) => `${CHECK.roman}1 se ${max} tak number bhejein.`,
    ur: (max) => `${CHECK.ur}1 سے ${max} تک نمبر بھیجیں۔`,
  },
  bookName: {
    en: `${BOOKING.en}May I have your full name?`,
    roman: `${BOOKING.roman}Aap ka poora naam kya hai?`,
    ur: `${BOOKING.ur}آپ کا پورا نام کیا ہے؟`,
  },
  bookNameHint: {
    en: `${CHECK.en}Please send your name in letters, for example: Ahmed Khan.`,
    roman: `${CHECK.roman}Apna naam huroof mein bhejein, maslan: Ahmed Khan.`,
    ur: `${CHECK.ur}اپنا نام حروف میں بھیجیں، مثلاً: احمد خان۔`,
  },
  bookAddress: {
    en: (saved) => `${BOOKING.en}Where should the technician come?\n\n${saved ? `1. Use my saved address: ${saved}\n\nOr type another address (house number and street).` : 'Please send the house number and street.'}`,
    roman: (saved) => `${BOOKING.roman}Technician kahan aaye?\n\n${saved ? `1. Mera saved address: ${saved}\n\nYa doosra address likhein (ghar ka number aur street).` : 'Ghar ka number aur street likh kar bhejein.'}`,
    ur: (saved) => `${BOOKING.ur}ٹیکنیشن کہاں آئے؟\n\n${saved ? `1. میرا محفوظ پتہ: ${saved}\n\nیا دوسرا پتہ لکھیں (گھر کا نمبر اور گلی)۔` : 'گھر کا نمبر اور گلی لکھ کر بھیجیں۔'}`,
  },
  bookAddressHint: {
    en: `${CHECK.en}Please send the house number and street, for example: House 12, Street 4, Block B.`,
    roman: `${CHECK.roman}Ghar ka number aur street bhejein, maslan: House 12, Street 4, Block B.`,
    ur: `${CHECK.ur}گھر کا نمبر اور گلی بھیجیں، مثلاً: مکان 12، گلی 4، بلاک بی۔`,
  },
  bookArea: {
    en: `${BOOKING.en}Which area of Lahore is it in? (for example Johar Town or DHA Phase 5)`,
    roman: `${BOOKING.roman}Yeh Lahore ke kis area mein hai? (maslan Johar Town ya DHA Phase 5)`,
    ur: `${BOOKING.ur}یہ لاہور کے کس علاقے میں ہے؟ (مثلاً جوہر ٹاؤن یا ڈی ایچ اے فیز 5)`,
  },
  bookAreaHint: {
    en: `${CHECK.en}Please send the name of the area, for example: Johar Town.`,
    roman: `${CHECK.roman}Area ka naam bhejein, maslan: Johar Town.`,
    ur: `${CHECK.ur}علاقے کا نام بھیجیں، مثلاً: جوہر ٹاؤن۔`,
  },
  bookDate: {
    en: (days) => `${BOOKING.en}📅 Which day suits you for the visit?\n\n${numbered(days)}\n\nOr type another date, for example 15 Dec.`,
    roman: (days) => `${BOOKING.roman}📅 Visit ke liye kaun sa din theek hai?\n\n${numbered(days)}\n\nYa koi aur tareekh likhein, maslan 15 Dec.`,
    ur: (days) => `${BOOKING.ur}📅 وزٹ کے لیے کون سا دن ٹھیک ہے؟\n\n${numbered(days)}\n\nیا کوئی اور تاریخ لکھیں، مثلاً 15 Dec۔`,
  },
  bookDateHint: {
    en: (problem, last) => CHECK.en + ({
      early: 'Visits can be booked from tomorrow onwards. Please choose another day.',
      late: `Visits can be booked up to ${last}. Please choose an earlier day.`,
      unknown: 'I could not read that date. Reply 1, 2 or 3, or type a date such as 15 Dec or 15/12.',
    }[problem]),
    roman: (problem, last) => CHECK.roman + ({
      early: 'Visit kal ya us ke baad ke liye book ho sakti hai. Koi aur din chunein.',
      late: `Visit ${last} tak book ho sakti hai. Is se pehle ka din chunein.`,
      unknown: 'Yeh tareekh samajh nahi aayi. 1, 2 ya 3 bhejein, ya tareekh likhein jaise 15 Dec ya 15/12.',
    }[problem]),
    ur: (problem, last) => CHECK.ur + ({
      early: 'وزٹ کل یا اس کے بعد کے لیے بک ہو سکتا ہے۔ کوئی اور دن چنیں۔',
      late: `وزٹ ${last} تک بک ہو سکتا ہے۔ اس سے پہلے کا دن چنیں۔`,
      unknown: 'یہ تاریخ سمجھ نہیں آئی۔ 1، 2 یا 3 بھیجیں، یا تاریخ لکھیں جیسے 15 Dec یا 15/12۔',
    }[problem]),
  },
  bookWindow: {
    en: `${BOOKING.en}What time of day suits you?\n\n${numbered(['Morning (9 am to 12 noon)', 'Afternoon (12 noon to 3 pm)', 'Evening (3 pm to 6 pm)', 'Any time'])}`,
    roman: `${BOOKING.roman}Din ka kaun sa waqt theek hai?\n\n${numbered(['Subah (9 se 12 baje)', 'Dopahar (12 se 3 baje)', 'Shaam (3 se 6 baje)', 'Koi bhi waqt'])}`,
    ur: `${BOOKING.ur}دن کا کون سا وقت ٹھیک ہے؟\n\n${numbered(['صبح (9 سے 12 بجے)', 'دوپہر (12 سے 3 بجے)', 'شام (3 سے 6 بجے)', 'کوئی بھی وقت'])}`,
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
    en: 'ℹ️ Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
    roman: 'ℹ️ Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
    ur: 'ℹ️ Inspection charges for systems not installed by SolarCare will be confirmed by our team before the visit.',
  },
  bookSummary: {
    en: (s) => [`${head('📋', 'Check Your Booking')}*Problem:* ${s.category}`, `*Details:* ${s.issue}`, `*System:* ${s.system}`, `*Address:* ${s.address}`, `*Preferred time:* ${s.when}`, ...(s.inspection ? ['', s.inspection] : []), '', 'Reply *confirm* to book, *back* to change an answer, or *cancel* to stop.'].join('\n'),
    roman: (s) => [`${head('📋', 'Apni Booking Check Karein')}*Masla:* ${s.category}`, `*Tafseel:* ${s.issue}`, `*System:* ${s.system}`, `*Address:* ${s.address}`, `*Pasandeeda waqt:* ${s.when}`, ...(s.inspection ? ['', s.inspection] : []), '', 'Book karne ke liye *confirm*, jawab badalne ke liye *back*, ya rokne ke liye *cancel* bhejein.'].join('\n'),
    ur: (s) => [`${head('📋', 'اپنی بکنگ چیک کریں')}*مسئلہ:* ${s.category}`, `*تفصیل:* ${s.issue}`, `*سسٹم:* ${s.system}`, `*پتہ:* ${s.address}`, `*پسندیدہ وقت:* ${s.when}`, ...(s.inspection ? ['', s.inspection] : []), '', 'بک کرنے کے لیے *confirm*، جواب بدلنے کے لیے *back*، یا روکنے کے لیے *cancel* بھیجیں۔'].join('\n'),
  },
  bookConfirmHint: {
    en: `${CHECK.en}Reply *confirm* to book the visit, *back* to change an answer, or *cancel* to stop.`,
    roman: `${CHECK.roman}Visit book karne ke liye *confirm*, jawab badalne ke liye *back*, ya rokne ke liye *cancel* bhejein.`,
    ur: `${CHECK.ur}وزٹ بک کرنے کے لیے *confirm*، جواب بدلنے کے لیے *back*، یا روکنے کے لیے *cancel* بھیجیں۔`,
  },
  bookSlots: {
    en: (wanted, slots) => `${head('📅', 'Choose Another Time')}Sorry, no technician is free on ${wanted}. The next free times are:\n\n${numbered([...slots, 'None of these suit me'])}\n\nReply with the number.`,
    roman: (wanted, slots) => `${head('📅', 'Doosra Waqt Chunein')}Maazrat, ${wanted} ko koi technician free nahi hai. Agle free waqt yeh hain:\n\n${numbered([...slots, 'In mein se koi theek nahi'])}\n\nNumber bhejein.`,
    ur: (wanted, slots) => `${head('📅', 'دوسرا وقت چنیں')}معذرت، ${wanted} کو کوئی ٹیکنیشن فارغ نہیں ہے۔ اگلے فارغ اوقات یہ ہیں:\n\n${numbered([...slots, 'ان میں سے کوئی ٹھیک نہیں'])}\n\nنمبر بھیجیں۔`,
  },
  bookSlotTaken: {
    en: '⏳ That time has just been taken by another booking.',
    roman: '⏳ Yeh waqt abhi kisi aur booking ne le liya hai.',
    ur: '⏳ یہ وقت ابھی کسی اور بکنگ نے لے لیا ہے۔',
  },
  bookDone: {
    en: (ticketId, when, technician) => `${head('✅', 'Visit Booked')}🎫 Ticket: *${ticketId}*\n📅 Time: *${when}*\n🔧 Technician: ${technician}\n\nThe technician will contact you before arriving.`,
    roman: (ticketId, when, technician) => `${head('✅', 'Visit Book Ho Gayi')}🎫 Ticket: *${ticketId}*\n📅 Waqt: *${when}*\n🔧 Technician: ${technician}\n\nTechnician aane se pehle aap se rabta karega.`,
    ur: (ticketId, when, technician) => `${head('✅', 'وزٹ بک ہو گیا')}🎫 ٹکٹ: *${ticketId}*\n📅 وقت: *${when}*\n🔧 ٹیکنیشن: ${technician}\n\nٹیکنیشن آنے سے پہلے آپ سے رابطہ کرے گا۔`,
  },
  bookExistingVisit: {
    en: (ticketId, when, technician) => `${head('📅', 'Visit Already Booked')}🎫 Ticket: *${ticketId}*\n📅 Time: *${when}*\n🔧 Technician: ${technician}`,
    roman: (ticketId, when, technician) => `${head('📅', 'Visit Pehle Se Book Hai')}🎫 Ticket: *${ticketId}*\n📅 Waqt: *${when}*\n🔧 Technician: ${technician}`,
    ur: (ticketId, when, technician) => `${head('📅', 'وزٹ پہلے سے بک ہے')}🎫 ٹکٹ: *${ticketId}*\n📅 وقت: *${when}*\n🔧 ٹیکنیشن: ${technician}`,
  },
  bookAnswerVisit: {
    en: 'Reply *1* to confirm this time or *2* for another time.',
    roman: 'Yeh waqt confirm karne ke liye *1*, doosre waqt ke liye *2* bhejein.',
    ur: 'یہ وقت کنفرم کرنے کے لیے *1*، دوسرے وقت کے لیے *2* بھیجیں۔',
  },
  bookExisting: {
    en: (ticketId) => `${head('🎫', 'Ticket Already Open')}You already have ticket *${ticketId}* for this problem, so we added your new report to it.`,
    roman: (ticketId) => `${head('🎫', 'Ticket Pehle Se Khula Hai')}Is maslay ke liye ticket *${ticketId}* pehle se khula hai, is liye nayi report usi mein shamil kar di gayi hai.`,
    ur: (ticketId) => `${head('🎫', 'ٹکٹ پہلے سے کھلا ہے')}اس مسئلے کے لیے ٹکٹ *${ticketId}* پہلے سے کھلا ہے، اس لیے نئی رپورٹ اسی میں شامل کر دی گئی ہے۔`,
  },
  bookNoVisit: {
    en: (ticketId) => `${head('📝', 'Request Saved')}🎫 Ticket: *${ticketId}*\n\nOur team will contact you to arrange the visit time.`,
    roman: (ticketId) => `${head('📝', 'Request Save Ho Gayi')}🎫 Ticket: *${ticketId}*\n\nHamari team visit ka waqt tay karne ke liye aap se rabta karegi.`,
    ur: (ticketId) => `${head('📝', 'درخواست محفوظ ہو گئی')}🎫 ٹکٹ: *${ticketId}*\n\nہماری ٹیم وزٹ کا وقت طے کرنے کے لیے آپ سے رابطہ کرے گی۔`,
  },
  bookTrack: {
    en: 'You can follow the ticket on the SolarCare website under *Support Tickets*.',
    roman: 'Ticket SolarCare website par *Support Tickets* mein dekh sakte hain.',
    ur: 'ٹکٹ سولر کیئر ویب سائٹ پر *Support Tickets* میں دیکھ سکتے ہیں۔',
  },

  // ----- Overdue payment: no normal service ticket, but always an explanation -----
  walletBlocked: {
    en: (balance) => `${head('💳', 'Payment Overdue')}Sorry, I cannot open a service request right now. The due date of a payment has passed and *PKR ${money(balance)}* is still unpaid.\n\nYou can pay on the SolarCare website under *Wallet*. Once it is paid, we will be happy to arrange the service.\n\n⚠️ In any danger (sparks, smoke, burning smell or electric shock), tell me right away and we will help at once.\n\n📞 To talk to our team, reply *agent*.`,
    roman: (balance) => `${head('💳', 'Payment Ki Due Date Guzar Gayi')}Maazrat, main abhi service request nahi khol sakta. Aap ki payment ki due date guzar chuki hai aur *PKR ${money(balance)}* abhi baqi hai.\n\nAdaigi SolarCare website par *Wallet* mein karein. Us ke baad hum khushi se service ka intezam karenge.\n\n⚠️ Koi khatra ho (chingari, dhuwan, jalne ki boo ya current lagna) to foran batayein, hum fori madad karenge.\n\n📞 Hamari team se baat ke liye *agent* bhejein.`,
    ur: (balance) => `${head('💳', 'ادائیگی کی تاریخ گزر گئی')}معذرت، میں ابھی سروس کی درخواست نہیں کھول سکتا۔ آپ کی ادائیگی کی آخری تاریخ گزر چکی ہے اور *PKR ${money(balance)}* ابھی باقی ہے۔\n\nادائیگی سولر کیئر ویب سائٹ پر *Wallet* میں کریں۔ اس کے بعد ہم خوشی سے سروس کا انتظام کریں گے۔\n\n⚠️ کوئی خطرہ ہو (چنگاری، دھواں، جلنے کی بو یا کرنٹ لگنا) تو فوراً بتائیں، ہم فوری مدد کریں گے۔\n\n📞 ہماری ٹیم سے بات کے لیے *agent* بھیجیں۔`,
  },

  // ----- Rating in the chat (the request itself is sent by the n8n "Rating Requests" workflow) -----
  rateHint: {
    en: `${head('⭐', 'Rate Our Service')}Reply with a number from *1* (poor) to *5* (excellent).`,
    roman: `${head('⭐', 'Service Ki Rating Dein')}*1* (kharab) se *5* (behtareen) tak koi number bhejein.`,
    ur: `${head('⭐', 'سروس کی ریٹنگ دیں')}*1* (خراب) سے *5* (بہترین) تک کوئی نمبر بھیجیں۔`,
  },
  rateSaved: {
    en: (stars, job) => `${head('⭐', 'Thank You!')}Your rating of *${stars} out of 5* is saved.\n${job}`,
    roman: (stars, job) => `${head('⭐', 'Shukriya!')}Aap ki rating *5 mein se ${stars}* save ho gayi hai.\n${job}`,
    ur: (stars, job) => `${head('⭐', 'شکریہ!')}آپ کی ریٹنگ *5 میں سے ${stars}* محفوظ ہو گئی ہے۔\n${job}`,
  },
  rateSorry: {
    en: (stars, job) => `${head('🙏', 'Thank You for Telling Us')}Your rating of *${stars} out of 5* is saved.\n${job}\n\nWe are sorry the service was not good. Our team has been informed and will contact you.`,
    roman: (stars, job) => `${head('🙏', 'Batane Ka Shukriya')}Aap ki rating *5 mein se ${stars}* save ho gayi hai.\n${job}\n\nHumein afsos hai ke service achi nahi rahi. Hamari team ko ittila de di gayi hai aur woh aap se rabta karegi.`,
    ur: (stars, job) => `${head('🙏', 'بتانے کا شکریہ')}آپ کی ریٹنگ *5 میں سے ${stars}* محفوظ ہو گئی ہے۔\n${job}\n\nہمیں افسوس ہے کہ سروس اچھی نہیں رہی۔ ہماری ٹیم کو اطلاع دے دی گئی ہے اور وہ آپ سے رابطہ کرے گی۔`,
  },
  rateReviewAsk: {
    en: '💬 Would you like to add a short review? Write a few words, or reply *skip*.',
    roman: '💬 Kya aap chand alfaaz mein review dena chahenge? Likh kar bhejein, ya *skip* bhejein.',
    ur: '💬 کیا آپ چند الفاظ میں رائے دینا چاہیں گے؟ لکھ کر بھیجیں، یا *skip* بھیجیں۔',
  },
  rateReviewAskLow: {
    en: '💬 Please tell us in a few words what went wrong, or reply *skip*.',
    roman: '💬 Chand alfaaz mein batayein ke kya masla hua, ya *skip* bhejein.',
    ur: '💬 چند الفاظ میں بتائیں کہ کیا مسئلہ ہوا، یا *skip* بھیجیں۔',
  },
  rateDone: {
    en: `${head('✅', 'Review Saved')}Thank you for helping us improve!`,
    roman: `${head('✅', 'Review Save Ho Gaya')}Behtari mein madad ka shukriya!`,
    ur: `${head('✅', 'رائے محفوظ ہو گئی')}بہتری میں مدد کا شکریہ!`,
  },
  rateSkipped: {
    en: `${head('✅', 'Rating Saved')}No problem, your rating is saved without a review. Thank you!`,
    roman: `${head('✅', 'Rating Save Ho Gayi')}Koi baat nahi, aap ki rating review ke baghair save hai. Shukriya!`,
    ur: `${head('✅', 'ریٹنگ محفوظ ہو گئی')}کوئی بات نہیں، آپ کی ریٹنگ رائے کے بغیر محفوظ ہے۔ شکریہ!`,
  },
  rateSafety: {
    en: `${SAFETY.en}If your system is unsafe right now, keep it switched off, do not touch it, and reply *agent* so our team contacts you.`,
    roman: `${SAFETY.roman}Agar system is waqt ghair mehfooz hai to usay band rakhein, haath na lagayein, aur *agent* bhejein taake hamari team aap se rabta kare.`,
    ur: `${SAFETY.ur}اگر سسٹم اس وقت غیر محفوظ ہے تو اسے بند رکھیں، ہاتھ نہ لگائیں، اور *agent* بھیجیں تاکہ ہماری ٹیم آپ سے رابطہ کرے۔`,
  },
  rateAlready: {
    en: `${head('⭐', 'Already Rated')}You have already rated this job. Thank you!`,
    roman: `${head('⭐', 'Rating Pehle Se Hai')}Aap is kaam ki rating pehle de chuke hain. Shukriya!`,
    ur: `${head('⭐', 'ریٹنگ پہلے سے موجود ہے')}آپ اس کام کی ریٹنگ پہلے دے چکے ہیں۔ شکریہ!`,
  },

  // ----- STOP / START, limits, files and location pins -----
  optOut: {
    en: `${head('🔕', 'Messages Turned Off')}You will no longer get SolarCare WhatsApp messages.\n\nReply *START* at any time to turn them back on.`,
    roman: `${head('🔕', 'Messages Band Ho Gaye')}Ab aap ko SolarCare ke WhatsApp messages nahi aayenge.\n\nDobara shuru karne ke liye *START* likh kar bhejein.`,
    ur: `${head('🔕', 'پیغامات بند ہو گئے')}اب آپ کو سولر کیئر کے واٹس ایپ پیغامات نہیں آئیں گے۔\n\nدوبارہ شروع کرنے کے لیے *START* بھیجیں۔`,
  },
  optIn: {
    en: `${head('🔔', 'Messages Turned On')}Welcome back! You will get SolarCare WhatsApp messages again.\n\nReply *STOP* at any time to turn them off.`,
    roman: `${head('🔔', 'Messages Shuru Ho Gaye')}Khush aamdeed! SolarCare ke WhatsApp messages dobara shuru ho gaye hain.\n\nBand karne ke liye *STOP* bhejein.`,
    ur: `${head('🔔', 'پیغامات شروع ہو گئے')}خوش آمدید! سولر کیئر کے واٹس ایپ پیغامات دوبارہ شروع ہو گئے ہیں۔\n\nبند کرنے کے لیے *STOP* بھیجیں۔`,
  },
  rateLimited: {
    en: (support) => `${head('⏳', 'Short Pause')}You have sent many messages in the last hour, so I will pause my replies for a while.${support ? `\n\n📞 For urgent help, contact SolarCare support at +${support}.` : ''}`,
    roman: (support) => `${head('⏳', 'Thora Waqfa')}Aap ne pichle ek ghante mein bohat messages bheje hain, is liye main kuch dair jawab nahi dunga.${support ? `\n\n📞 Fori madad ke liye SolarCare support se +${support} par rabta karein.` : ''}`,
    ur: (support) => `${head('⏳', 'تھوڑا وقفہ')}آپ نے پچھلے ایک گھنٹے میں بہت پیغامات بھیجے ہیں، اس لیے میں کچھ دیر جواب نہیں دوں گا۔${support ? `\n\n📞 فوری مدد کے لیے سولر کیئر سپورٹ سے +${support} پر رابطہ کریں۔` : ''}`,
  },
  locationThanks: {
    en: (tech, ref) => `${head('📍', 'Location Received')}Thank you! We have sent your location to your technician ${tech} for *${ref}*.`,
    roman: (tech, ref) => `${head('📍', 'Location Mil Gayi')}Shukriya! Aap ki location technician ${tech} ko *${ref}* ke liye bhej di gayi hai.`,
    ur: (tech, ref) => `${head('📍', 'لوکیشن مل گئی')}شکریہ! آپ کی لوکیشن *${ref}* کے لیے ٹیکنیشن ${tech} کو بھیج دی گئی ہے۔`,
  },
  locationNotNeeded: {
    en: `${head('📍', 'Location Received')}Thank you! No visit needs it right now. We will ask for it shortly before your next visit.`,
    roman: `${head('📍', 'Location Mil Gayi')}Shukriya! Is waqt kisi visit ko is ki zaroorat nahi. Agli visit se pehle hum dobara poochenge.`,
    ur: `${head('📍', 'لوکیشن مل گئی')}شکریہ! اس وقت کسی وزٹ کو اس کی ضرورت نہیں۔ اگلے وزٹ سے پہلے ہم دوبارہ پوچھیں گے۔`,
  },
  // To the technician: the customer's pin as coordinates, which can be pasted into Google Maps.
  locationForward: {
    en: (p) => `${head('📍', 'Customer Location')}Job: *${p.reference}*\nCustomer: ${p.customer} (+${p.phone})\nCoordinates: ${p.coordinates}${p.place ? `\nPlace: ${p.place}` : ''}${p.address ? `\nAddress on file: ${p.address}` : ''}\n\nPaste the coordinates into Google Maps, or open the job on the SolarCare website under *My Jobs*.`,
    roman: (p) => `${head('📍', 'Customer Ki Location')}Job: *${p.reference}*\nCustomer: ${p.customer} (+${p.phone})\nCoordinates: ${p.coordinates}${p.place ? `\nJagah: ${p.place}` : ''}${p.address ? `\nAddress: ${p.address}` : ''}\n\nCoordinates Google Maps mein paste karein, ya SolarCare website par *My Jobs* mein job kholein.`,
    ur: (p) => `${head('📍', 'کسٹمر کی لوکیشن')}کام: *${p.reference}*\nکسٹمر: ${p.customer} (+${p.phone})\nکوآرڈینیٹس: ${p.coordinates}${p.place ? `\nجگہ: ${p.place}` : ''}${p.address ? `\nپتہ: ${p.address}` : ''}\n\nکوآرڈینیٹس گوگل میپس میں پیسٹ کریں، یا سولر کیئر ویب سائٹ پر *My Jobs* میں کام کھولیں۔`,
  },
  media: {
    en: `${head('📎', 'File Received')}Thank you! I can only read text, so please describe the problem in a few words.\n\nYou can add photos to a ticket on the SolarCare website under *Support Tickets*.`,
    roman: `${head('📎', 'File Mil Gayi')}Shukriya! Main sirf text parh sakta hoon, is liye masla chand alfaaz mein likh dein.\n\nPhotos SolarCare website par *Support Tickets* mein ticket ke sath laga sakte hain.`,
    ur: `${head('📎', 'فائل مل گئی')}شکریہ! میں صرف تحریر پڑھ سکتا ہوں، اس لیے مسئلہ چند الفاظ میں لکھ دیں۔\n\nتصاویر سولر کیئر ویب سائٹ پر *Support Tickets* میں ٹکٹ کے ساتھ لگا سکتے ہیں۔`,
  },

  // ----- Answers to a booked visit ("1" / "2") -----
  visitConfirmed: {
    en: (ref, when, tech) => `${head('✅', 'Visit Confirmed')}🎫 Ticket: *${ref}*\n📅 Time: *${when}*\n🔧 Technician: ${tech}\n\nThank you! See you then.`,
    roman: (ref, when, tech) => `${head('✅', 'Visit Confirm Ho Gayi')}🎫 Ticket: *${ref}*\n📅 Waqt: *${when}*\n🔧 Technician: ${tech}\n\nShukriya!`,
    ur: (ref, when, tech) => `${head('✅', 'وزٹ کنفرم ہو گیا')}🎫 ٹکٹ: *${ref}*\n📅 وقت: *${when}*\n🔧 ٹیکنیشن: ${tech}\n\nشکریہ!`,
  },
  visitChange: {
    en: (ref) => `${head('🔄', 'New Time Requested')}🎫 Ticket: *${ref}*\n\nOur team will find another time and send it to you. You can reply with the days and times that suit you.`,
    roman: (ref) => `${head('🔄', 'Naye Waqt Ki Request')}🎫 Ticket: *${ref}*\n\nHamari team naya waqt dhoond kar aap ko bhej degi. Aap apna munasib din aur waqt likh kar bhej sakte hain.`,
    ur: (ref) => `${head('🔄', 'نئے وقت کی درخواست')}🎫 ٹکٹ: *${ref}*\n\nہماری ٹیم نیا وقت تلاش کر کے آپ کو بھیج دے گی۔ آپ اپنا مناسب دن اور وقت لکھ کر بھیج سکتے ہیں۔`,
  },
  otherVisits: {
    en: (refs, n) => `📅 You also have ${n > 1 ? `${n} visits` : 'a visit'} waiting for your answer: ${refs}.\n\nReply *1* to confirm the next one or *2* for another time.`,
    roman: (refs, n) => `📅 Aap ki ${n > 1 ? `${n} aur visits` : 'ek aur visit'} jawab ka intezar kar rahi ${n > 1 ? 'hain' : 'hai'}: ${refs}.\n\nAgli visit confirm karne ke liye *1*, doosre waqt ke liye *2* bhejein.`,
    ur: (refs, n) => `📅 آپ ${n > 1 ? `کے ${n} اور وزٹ` : 'کا ایک اور وزٹ'} جواب کے منتظر ہیں: ${refs}۔\n\nاگلا وزٹ کنفرم کرنے کے لیے *1*، دوسرے وقت کے لیے *2* بھیجیں۔`,
  },

  // ----- Handoff to the support team -----
  handoff: {
    en: `${SUPPORT.en}Sure, I am passing you to our support team.`,
    roman: `${SUPPORT.roman}Theek hai, main aap ko hamari support team ke hawale kar raha hoon.`,
    ur: `${SUPPORT.ur}ٹھیک ہے، میں آپ کو ہماری سپورٹ ٹیم کے حوالے کر رہا ہوں۔`,
  },
  ticketCreated: {
    en: (id, order) => `🎫 Your support ticket: *${id}*${order ? ` (order ${order})` : ''}`,
    roman: (id, order) => `🎫 Aap ka support ticket: *${id}*${order ? ` (order ${order})` : ''}`,
    ur: (id, order) => `🎫 آپ کا سپورٹ ٹکٹ: *${id}*${order ? ` (آرڈر ${order})` : ''}`,
  },
  ticketExisting: {
    en: (id) => `🎫 This is already with our support team in ticket *${id}*. We have alerted them again.`,
    roman: (id) => `🎫 Yeh pehle se ticket *${id}* mein hamari support team ke paas hai. Humne unhein dobara alert kar diya hai.`,
    ur: (id) => `🎫 یہ پہلے سے ٹکٹ *${id}* میں ہماری سپورٹ ٹیم کے پاس ہے۔ ہم نے انہیں دوبارہ آگاہ کر دیا ہے۔`,
  },
  visitBooked: {
    en: (when, tech) => `📅 Technician visit: *${when}* with ${tech}.\nReply *1* to confirm this time or *2* for another time.`,
    roman: (when, tech) => `📅 Technician visit: *${when}*, ${tech} ke sath.\nYeh waqt confirm karne ke liye *1*, doosre waqt ke liye *2* bhejein.`,
    ur: (when, tech) => `📅 ٹیکنیشن وزٹ: *${when}*، ${tech} کے ساتھ۔\nیہ وقت کنفرم کرنے کے لیے *1*، دوسرے وقت کے لیے *2* بھیجیں۔`,
  },
  nextSteps: {
    en: (safety) => `${safety ? '⚠️ Until a technician has checked it, keep the system switched off and do not touch it.\n\n' : ''}Our team will contact you soon. You can follow the ticket on the SolarCare website under *Support Tickets*.`,
    roman: (safety) => `${safety ? '⚠️ Jab tak technician check na kar le, system band rakhein aur usay haath na lagayein.\n\n' : ''}Hamari team jald aap se rabta karegi. Ticket SolarCare website par *Support Tickets* mein dekh sakte hain.`,
    ur: (safety) => `${safety ? '⚠️ جب تک ٹیکنیشن چیک نہ کر لے، سسٹم بند رکھیں اور اسے ہاتھ نہ لگائیں۔\n\n' : ''}ہماری ٹیم جلد آپ سے رابطہ کرے گی۔ ٹکٹ سولر کیئر ویب سائٹ پر *Support Tickets* میں دیکھ سکتے ہیں۔`,
  },
  noOrderForTicket: {
    en: (support) => `${SUPPORT.en}I could not find an order to open a support ticket for.${support ? `\n\nPlease contact our team at +${support}.` : ''}`,
    roman: (support) => `${SUPPORT.roman}Mujhe ticket kholne ke liye koi order nahi mila.${support ? `\n\nMeharbani kar ke hamari team se +${support} par rabta karein.` : ''}`,
    ur: (support) => `${SUPPORT.ur}مجھے ٹکٹ کھولنے کے لیے کوئی آرڈر نہیں ملا۔${support ? `\n\nبراہ کرم ہماری ٹیم سے +${support} پر رابطہ کریں۔` : ''}`,
  },
  guestSupport: {
    en: (support) => (support ? `${SUPPORT.en}For urgent help, please contact our team at +${support}.` : ''),
    roman: (support) => (support ? `${SUPPORT.roman}Fori madad ke liye hamari team se +${support} par rabta karein.` : ''),
    ur: (support) => (support ? `${SUPPORT.ur}فوری مدد کے لیے ہماری ٹیم سے +${support} پر رابطہ کریں۔` : ''),
  },
  guestInvite: {
    en: '👤 To check your orders, payments and warranty here on WhatsApp, register on the SolarCare website with this WhatsApp number.',
    roman: '👤 Apne orders, payment aur warranty yahan WhatsApp par dekhne ke liye isi WhatsApp number se SolarCare website par register karein.',
    ur: '👤 اپنے آرڈر، ادائیگی اور وارنٹی یہاں واٹس ایپ پر دیکھنے کے لیے اسی واٹس ایپ نمبر سے سولر کیئر ویب سائٹ پر رجسٹر کریں۔',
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

// An AI answer as WhatsApp text: no links, WhatsApp bold and bullets instead of Markdown, and no
// title line copied from earlier messages (assistantAnswer adds it).
export function formatAnswer(text) {
  return withoutLinks(text)
    .replace(/^🤖 \*[^*\n]+\*\s*/u, '')
    .replace(/^#{1,6}\s+(.+)$/gm, (_, title) => `*${title.replace(/\*/g, '')}*`)
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ')
    .trim();
}
