// WhatsApp conversation flows (WhatsApp module): the per-number state machine behind the main
// menu. The state lives in ChatSession.flow (flow name, step, answers, expected input). Technician
// booking and ratings are fixed steps run by this engine; Gemini never decides a step, a price or
// a booking. Each flow file registers its steps with defineFlow(). Orders stay on the website.
import { SAFETY_KEYWORDS } from './tickets.js';
import { say, joinCards } from './whatsappMessages.js';

export const FLOW_EXPIRY_HOURS = 24; // an unfinished flow is closed after this long
const WELCOME_BACK_MINUTES = 30; // a longer pause gets "welcome back" and the full question again
// Flows that collect answers step by step (the menu and the assistant mode are not).
export const STEP_FLOWS = ['booking', 'rating'];
const FLOW_LABEL_KEYS = { booking: 'flowBooking', rating: 'flowRating' };

const ROMAN_URDU_PATTERN = /\b(hai|hain|nahi|nahin|kya|kia|mera|meri|mere|mujhe|aap|ap ka|karo|karein|kijiye|raha|rahi|kab|kyun|kaise|theek|shukriya|haan|bijli|chal raha|band hai|masla|kaam nahi|chahiye|kitn[ai]|karn[ai]|salam|assalam|lekin|abhi|bhi|acha|theek|tak|kal|gay[aie]|gai|rahe|rh[aie]|chal[aie]|kharab|bata(?:o|ye?n|in|yein|dein?)|kes[aei]|kaisa|kaisi|toot|h[au]mar[aie]|qeemat|keemat|zyada|ziada|jaldi|safai|saaf|lagwana|karwana|boh[ao]t|yeh|ye|woh|hum|mera|tumhara|paise|dobara|pehle|baad|mein|aur|ki|ka|ke|se)\b/i;
const QUESTION_PATTERN = /\?\s*$|^(what|how|why|when|where|which|who|can|could|do|does|is|are|will|kya|kab|kaise|kyun|kitna|kitne|kitni|kahan|kon|kaun)\b/i;

// Words that work in every step (checked on the whole message, never inside a longer sentence).
const COMMANDS = [
  ['menu', /^(menu|main menu|mainmenu|options|home|مینو)$/i],
  ['greeting', /^(hi+|hello+|hey+|helo|salam|salaam|slam|assalam[- ]?o[- ]?alaikum|assalamu? ?alaikum|aoa|السلام علیکم|سلام)$/i],
  ['back', /^(back|go back|previous|peeche|wapas|pichla)$/i],
  ['cancel', /^(cancel|cancel it|cancel karo|cancel kar do|cancel kar dein|exit|quit)$/i],
  ['restart', /^(restart|start again|start over|dobara shuru|dobara shuru karo)$/i],
  ['agent', /^(agent|human|support|representative|customer care|operator|insaan)$/i],
];

// Menu choices by number or by a short phrase ("order", "technician", "help").
const MENU_WORDS = [
  ['order', /\b(order|buy|purchase|estimate|quote|quotation|khareed\w*|lagwan\w*)\b/i],
  ['booking', /\b(technician|booking|book|repair|service visit|mistri|engineer)\b/i],
  ['assistant', /\b(assistant|help|question|sawal|madad)\b/i],
];
const MENU_ORDER = ['order', 'booking', 'assistant'];

const FLOWS = {};

// Registers the steps of one flow: { steps: [{ key, expects, skip?, ask, read }] }. Step options:
// acceptsAnyText (every text is an answer), handlesSafety (the step reads safety reports itself).
// Flow option cancelText(ctx): for a flow that saves as it goes; "cancel" then sends this text
// instead of "Nothing was saved", and an unfinished flow is closed without a message.
// ask(ctx) returns the question; read(ctx, input) returns one of:
//   { error }                       stay on the step and send the hint
//   { value, goto?, note? }         save the answer and go to the next step (or to `goto`)
//   { reply: [texts] }              answer without leaving the step
//   { end: [texts], handled?, next? } the flow is finished; `next` = { name, answers, refs } starts another
export function defineFlow(name, definition) {
  FLOWS[name] = definition;
}

// The message without extra spaces and end punctuation, for commands and choices.
export function normalizeInput(text) {
  return String(text || '').trim().replace(/[.!?،۔]+$/g, '').replace(/\s+/g, ' ').trim();
}

// The global command a whole message stands for, or null.
export function detectCommand(text) {
  const input = normalizeInput(text);
  if (!input) return null;
  return COMMANDS.find(([, pattern]) => pattern.test(input))?.[0] || null;
}

// A numbered choice such as "2", "2.", "option 2" or "#2" between 1 and max, or null.
export function parseChoice(text, max) {
  const match = /^(?:option|number|no\.?|#)?\s*(\d{1,2})[.)]?$/i.exec(normalizeInput(text));
  const n = match ? Number(match[1]) : null;
  return n && n >= 1 && n <= max ? n : null;
}

// Which menu option a message picks: 'order', 'booking', 'assistant' or null.
export function parseMenuChoice(text) {
  const n = parseChoice(text, MENU_ORDER.length);
  if (n) return MENU_ORDER[n - 1];
  const input = normalizeInput(text);
  if (!input || input.split(' ').length > 4) return null;
  return MENU_WORDS.find(([, pattern]) => pattern.test(input))?.[0] || null;
}

// Language of the chat: Urdu script, Roman Urdu or English. A short answer such as "2" or "350"
// says nothing about the language, so the chat keeps the language it already had.
export function pickLanguage(text, previous) {
  if (/[؀-ۿ]/.test(text)) return 'ur';
  if (ROMAN_URDU_PATTERN.test(text)) return 'roman';
  const words = String(text).match(/[a-z]{2,}/gi) || [];
  return words.length >= 2 ? 'en' : previous || 'en';
}

// True when a flow was last touched more than 24 hours ago.
export function isFlowExpired(flow, now = new Date()) {
  if (!flow?.name || !flow.updatedAt) return false;
  return now - new Date(flow.updatedAt) > FLOW_EXPIRY_HOURS * 3600000;
}

// True for a message that reads like a question rather than an answer to the current step.
export function looksLikeQuestion(text) {
  const input = String(text || '').trim();
  return input.split(/\s+/).length >= 3 && QUESTION_PATTERN.test(input);
}

// Puts the conversation into a flow at a step (answers and linked records can be carried over).
export function setFlow(session, name, step, { answers = {}, refs = {} } = {}, now = new Date()) {
  const expects = FLOWS[name]?.steps.find((s) => s.key === step)?.expects || 'choice';
  session.flow = { name, step, expects, answers, order: refs.order, ticket: refs.ticket, appointment: refs.appointment, startedAt: now, updatedAt: now };
  session.markModified('flow');
}

// Ends the active flow.
export function clearFlow(session) {
  session.set('flow', undefined);
}

// The active flow of a conversation, or null.
export const activeFlow = (session) => (session.flow?.name ? session.flow : null);

// The main menu (it carries the greeting, so a chat never gets a welcome and a menu); the chat then
// waits for a menu choice. `before`: notes shown at the top of the menu instead of the greeting.
function showMenu(ctx, { before = [] } = {}) {
  setFlow(ctx.session, 'menu', 'choose', {}, ctx.now);
  const firstName = String(ctx.user?.name || '').trim().split(' ')[0];
  return [...before, say(ctx.lang, 'menu', firstName, !before.length)];
}

// The name of a step flow inside a sentence ("your order").
const flowLabel = (ctx, name) => say(ctx.lang, FLOW_LABEL_KEYS[name] || 'flowBooking');

// The step definition the conversation is on.
const currentStep = (flow) => FLOWS[flow.name]?.steps.find((s) => s.key === flow.step);

// The first step at or after `fromIndex` that is not skipped for this customer.
async function nextStepFrom(ctx, name, fromIndex) {
  const steps = FLOWS[name].steps;
  for (let i = fromIndex; i < steps.length; i += 1) {
    if (!steps[i].skip || !(await steps[i].skip(ctx))) return steps[i];
  }
  return null;
}

// Moves the conversation to a step and returns its question.
async function goToStep(ctx, step) {
  const flow = ctx.session.flow;
  flow.step = step.key;
  flow.expects = step.expects || 'choice';
  flow.updatedAt = ctx.now;
  ctx.session.markModified('flow');
  return step.ask(ctx);
}

// Starts a step flow at its first step. A flow that is not registered points to the website.
async function startStepFlow(ctx, name, { answers = {}, refs = {}, before = [] } = {}) {
  if (!FLOWS[name]) {
    return { handled: 'menu_link', texts: [...before, say(ctx.lang, 'bookingOnWebsite')] };
  }
  setFlow(ctx.session, name, FLOWS[name].steps[0].key, { answers, refs }, ctx.now);
  ctx.flow = ctx.session.flow;
  ctx.answers = ctx.flow.answers;
  const first = await nextStepFrom(ctx, name, 0);
  return { handled: `${name}_started`, texts: [...before, await goToStep(ctx, first)] };
}

// Opens what a menu choice stands for. Orders are placed on the website, so option 1 says where to find them.
function openMenuChoice(ctx, choice) {
  if (choice === 'order') return { handled: 'menu_link', texts: [say(ctx.lang, 'orderOnWebsite')] };
  if (choice === 'assistant') {
    setFlow(ctx.session, 'assistant', 'chat', {}, ctx.now);
    ctx.session.flow.expects = 'text';
    return { handled: 'assistant_mode', texts: [say(ctx.lang, 'assistantStart')] };
  }
  return startStepFlow(ctx, choice);
}

// "back": the previous step of the flow that is not skipped, asked again.
async function goBack(ctx) {
  const steps = FLOWS[ctx.flow.name].steps;
  const index = steps.findIndex((s) => s.key === ctx.flow.step);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (steps[i].noBack) break;
    if (!steps[i].skip || !(await steps[i].skip(ctx))) return { handled: 'flow_back', texts: [await goToStep(ctx, steps[i])] };
  }
  return { handled: 'flow_back', texts: [say(ctx.lang, 'firstStep')] };
}

// One message inside a step flow: validates it for the current step and moves on.
async function runStep(ctx) {
  const { flow, session } = ctx;
  const step = currentStep(flow);
  if (!step) return { handled: 'menu', texts: showMenu(ctx) };
  const label = flowLabel(ctx, flow.name);
  const longPause = ctx.now - new Date(flow.updatedAt) > WELCOME_BACK_MINUTES * 60000;
  const askAgain = async (first) => [first, await step.ask(ctx)];

  if (ctx.image && step.expects !== 'image') return { handled: 'flow_invalid', texts: await askAgain(say(ctx.lang, 'imageNotExpected')) };
  if (!ctx.text && !ctx.image) return { handled: 'flow_invalid', texts: await askAgain(say(ctx.lang, 'textExpected')) };

  // A safety report always goes to the assistant (it escalates at once); the flow stays open.
  if (ctx.text && !step.acceptsAnyText && !step.handlesSafety && SAFETY_KEYWORDS.test(ctx.text)) {
    return { pass: true, resumeText: joinCards(ctx.lang, [say(ctx.lang, 'resume', label), await step.ask(ctx)]) };
  }

  const result = await step.read(ctx, ctx.text);
  if (result.error) {
    // A question in the middle of a flow is answered by the assistant, then the step is asked again.
    if (!step.acceptsAnyText && looksLikeQuestion(ctx.text)) {
      return { pass: true, resumeText: joinCards(ctx.lang, [say(ctx.lang, 'resume', label), await step.ask(ctx)]) };
    }
    const texts = longPause ? await askAgain(say(ctx.lang, 'welcomeBack', label)) : [result.error];
    flow.updatedAt = ctx.now;
    session.markModified('flow');
    return { handled: 'flow_invalid', texts };
  }
  if (result.reply) {
    flow.updatedAt = ctx.now;
    session.markModified('flow');
    return { handled: 'flow_step', texts: result.reply };
  }
  if ('value' in result) flow.answers[step.key] = result.value;

  if (result.end) {
    const finished = flow.name;
    clearFlow(session);
    if (result.next) return startStepFlow(ctx, result.next.name, { answers: result.next.answers, refs: result.next.refs, before: result.end });
    return { handled: result.handled || `${finished}_done`, texts: result.end };
  }

  const steps = FLOWS[flow.name].steps;
  const next = result.goto
    ? steps.find((s) => s.key === result.goto)
    : await nextStepFrom(ctx, flow.name, steps.findIndex((s) => s.key === step.key) + 1);
  if (!next) {
    clearFlow(session);
    return { handled: 'menu', texts: showMenu(ctx) };
  }
  return { handled: 'flow_step', texts: [...(result.note ? [result.note] : []), await goToStep(ctx, next)] };
}

/**
 * Decides what one incoming WhatsApp message does to the conversation state.
 * ctx: { session, user, phone, lang, text, image, now, isNewChat, otherPromptAt }
 * (otherPromptAt: when the newest visit or rating request this message could answer was sent)
 * @returns null (not a flow message: the assistant answers), { handled, texts } (replies to send),
 *   or { pass: true, wantsHuman?, resumeText? } (the assistant answers; the flow stays open).
 */
export async function routeFlow(ctx) {
  const { session } = ctx;
  const before = [];

  // 1. An unfinished flow is closed after 24 hours.
  if (isFlowExpired(session.flow, ctx.now)) {
    const savesAsItGoes = Boolean(FLOWS[session.flow.name]?.cancelText);
    if (STEP_FLOWS.includes(session.flow.name) && !savesAsItGoes) before.push(say(ctx.lang, 'expired', flowLabel(ctx, session.flow.name)));
    clearFlow(session);
  }
  const flow = activeFlow(session);
  if (flow && !flow.answers) flow.answers = {}; // Mongoose does not store an empty object
  ctx.flow = flow;
  ctx.answers = flow?.answers;
  const inSteps = Boolean(flow && STEP_FLOWS.includes(flow.name));
  const command = ctx.image ? null : detectCommand(ctx.text);

  // 2. Global commands.
  if (command === 'menu' || (command === 'greeting' && !inSteps)) {
    return { handled: 'menu', texts: showMenu(ctx, { before }) };
  }
  if (command === 'cancel') {
    const cancelled = inSteps ? FLOWS[flow.name]?.cancelText?.(ctx) || say(ctx.lang, 'cancelled', flowLabel(ctx, flow.name)) : null;
    return { handled: inSteps ? 'flow_cancelled' : 'menu', texts: showMenu(ctx, { before: [...before, ...(cancelled ? [cancelled] : [])] }) };
  }
  if (command === 'restart') {
    if (!inSteps) return { handled: 'menu', texts: showMenu(ctx, { before }) };
    const result = await startStepFlow(ctx, flow.name, { refs: { order: flow.order, ticket: flow.ticket, appointment: flow.appointment }, before: [say(ctx.lang, 'restarted', flowLabel(ctx, flow.name))] });
    return { ...result, handled: 'flow_restarted' };
  }
  if (command === 'back') {
    if (!inSteps) return { handled: 'menu', texts: showMenu(ctx, { before }) };
    return goBack(ctx);
  }
  if (command === 'agent') {
    const resumeText = inSteps ? joinCards(ctx.lang, [say(ctx.lang, 'resume', flowLabel(ctx, flow.name)), await currentStep(flow).ask(ctx)]) : '';
    return { pass: true, wantsHuman: true, resumeText };
  }

  // 3. Inside a step flow: the message is the answer to the current step.
  if (inSteps) return runStep(ctx);

  // 4. A photo, voice note or pin outside a flow is not a menu message.
  if (ctx.image || !ctx.text) return before.length ? { handled: 'flow_expired', texts: showMenu(ctx, { before }) } : null;

  // 5. Waiting at the menu: a choice opens it; anything else is a question for the assistant.
  if (flow?.name === 'menu') {
    // A digit answers the newest prompt: a visit or rating request sent after the menu wins.
    const digit = /^[1-5]$/.test(normalizeInput(ctx.text));
    const menuIsNewest = !ctx.otherPromptAt || new Date(flow.updatedAt) >= new Date(ctx.otherPromptAt);
    const choice = SAFETY_KEYWORDS.test(ctx.text) || (digit && !menuIsNewest) ? null : parseMenuChoice(ctx.text);
    if (choice) return openMenuChoice(ctx, choice);
    return null;
  }

  // 6. Assistant mode (menu option 3): every message goes to the assistant until "menu".
  if (flow?.name === 'assistant') {
    flow.updatedAt = ctx.now;
    session.markModified('flow');
    return { pass: true };
  }

  // 7. No flow: a new chat that opens with a few words gets the welcome and the menu, unless the
  // words answer a visit or rating request (the first WhatsApp message of many customers).
  if (before.length) return { handled: 'flow_expired', texts: showMenu(ctx, { before }) };
  if (ctx.isNewChat && !ctx.otherPromptAt && ctx.text.split(/\s+/).length <= 3 && !ctx.text.includes('?') && !SAFETY_KEYWORDS.test(ctx.text)) {
    return { handled: 'menu', texts: showMenu(ctx) };
  }
  return null;
}
