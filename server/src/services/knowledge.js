// Knowledge-base service: extracts PDF/text files, splits documents into searchable chunks,
// creates Gemini embeddings and retrieves the closest approved passages for RAG.
import { PDFParse } from 'pdf-parse';
import KnowledgeDoc from '../models/KnowledgeDoc.js';
import KnowledgeChunk from '../models/KnowledgeChunk.js';
import { embedText } from './ai.js';

const MAX_CHUNK_CHARS = 1400;
const CHUNK_OVERLAP = 180;
const LEXICAL_STOP_WORDS = new Set([
  'about', 'after', 'again', 'also', 'been', 'before', 'could', 'does', 'from', 'have',
  'hello', 'help', 'into', 'just', 'know', 'more', 'need', 'please', 'should', 'some',
  'tell', 'than', 'that', 'their', 'there', 'these', 'they', 'this', 'very', 'want',
  'were', 'what', 'when', 'where', 'which', 'will', 'with', 'would', 'your',
]);

// Project-owned starter content; equipment-specific manuals must come from manufacturers.
export const STARTER_DOCUMENTS = [
  {
    title: 'SolarCare customer FAQ',
    type: 'faq',
    content: `Solar estimates and quotations
SolarCare estimates are preliminary and remain subject to a physical site inspection, roof condition, shading, wiring condition and final technical confirmation. Estimated generation and savings depend on sunlight, weather, electricity tariff and net-metering rules.

Orders and advance payments
A customer can save an estimate or choose a standard package, then place an order with an installation address and preferred date. SolarCare issues a readable order number. The customer submits a bank-transfer reference and proof image for the configured advance amount. An administrator verifies or rejects the proof before scheduling.

Installation tracking
Order stages are Pending, Payment Verified, Scheduled, In Progress and Completed. Scheduling depends on verified payment, technician availability and stock. The customer can follow the timeline in the portal.

Receipts, warranty and support
Payment and installation receipts appear in the customer portal. Warranty starts when installation is completed. A customer should report a problem through Support Tickets with the order number, a clear description and photos when safe to take them. Safety-related complaints are escalated for a technician visit.`,
  },
  {
    title: 'Solar electrical safety guide',
    type: 'guide',
    content: `Stop self-service troubleshooting when there are sparks, smoke, a burning smell, melted or exposed wires, electric shock, unusual heat, fire, water near electrical equipment, or a breaker that repeatedly trips. Keep people away from the equipment and do not touch panels, cables, breakers or the inverter casing.

If it can be done without approaching the hazard, use the clearly labelled solar isolator or main supply switch. Do not open an inverter, distribution box or battery enclosure. Do not attempt temporary wiring repairs. For smoke, fire, shock or immediate danger, leave the area and contact local emergency services.

Report the issue in SolarCare Support Tickets and include the order number, what happened, when it started and any visible error code. Only take a photo from a safe distance. SolarCare will classify the case as safety-related and arrange qualified technical support.`,
  },
  {
    title: 'SolarCare warranty and service policy',
    type: 'policy',
    content: `Warranty coverage begins on the recorded installation completion date. The customer's warranty certificate lists each covered item, its model or specification, the coverage period and the valid-until date. The periods configured by SolarCare for panels, inverter, battery and installation workmanship are applied when the warranty is activated.

Coverage includes manufacturing defects in listed equipment and SolarCare installation workmanship for the periods shown on the certificate. Coverage does not include misuse, unauthorised repairs or modifications, deliberate damage, natural disasters, or grid electrical surges unless a written product warranty explicitly includes them.

To request service, the customer should open a Support Ticket in the portal using the related order. SolarCare records the complaint, warranty status, messages, appointment, technician notes and service outcome. Safety complaints cannot be closed as resolved until the required technician visit is completed.`,
  },
  {
    title: 'Preventive solar maintenance guide',
    type: 'guide',
    content: `Check the monitoring app or inverter display regularly for unexpected drops in generation or repeated error codes. Compare performance over similar sunny days instead of expecting identical production every day. Weather, dust, shade and seasonal daylight change output.

Inspect panels only from a safe ground-level position. Do not climb onto a roof, touch wiring or open electrical equipment. Arrange trained cleaning or maintenance when panels have visible heavy dust, bird droppings or debris. Avoid abrasive tools and unsafe high-pressure cleaning.

Keep the inverter area dry, ventilated and free from stored objects. Never cover ventilation openings. Report unusual noise, heat, smell, warning lights or repeated shutdowns through a Support Ticket. Keep receipts, warranty records and service history in the SolarCare portal for future visits.`,
  },
  {
    title: 'SolarCare portal and order tracking manual',
    type: 'manual',
    content: `Using the customer portal
The Overview page summarises the customer's latest quotation, orders, payments and support activity. Quote & Order contains saved estimates and the order flow. My Orders shows every order and its current timeline. Payments contains the advance-payment status. Receipts, Warranty, Service History and Support Tickets contain the records created later in the journey.

Order status meanings
Pending means the order exists but its advance payment is not verified. Payment Verified means the advance is accepted and scheduling can begin. Scheduled means an installation appointment and technician have been assigned. In Progress means the technician has started the job. Completed means the installation record, receipt and applicable warranty have been created. Cancelled means the order will not continue.

What the customer should do
Open the individual order for the most accurate status. If payment is pending, use its payment section. If an appointment is scheduled, use the date and technician details shown on that order. If the displayed facts appear wrong, create a Support Ticket and mention the order code. The assistant must never promise a date, status change or refund that is not present in the customer's account facts.`,
  },
  {
    title: 'SolarCare advance payment and receipt manual',
    type: 'manual',
    content: `Submitting an advance payment
Use the payment account displayed in the SolarCare portal. Enter the exact amount transferred and upload a clear proof image; the portal creates its own internal submission ID. The entered amount should not exceed the balance shown on the order. Do not share a banking password, PIN, one-time code or complete card details with SolarCare.

Automatic verification and retries
SolarCare checks for one unique recent Meezan credit notification with the exact submitted amount. If the first check does not verify, the customer may request one more check from the order after the live 15-second cooldown. There are two total checks and the retry must be started by the customer; the system does not retry on a timer. After the second unsuccessful check, the proof enters the administrator's manual approval queue. Approved partial payments are added to the received balance, and the order proceeds after the required advance is complete.
A saved quote remains in "Awaiting advance" while its linked payment is incomplete. It becomes "Ordered" only after approved payments cover the full required advance; merely opening the payment step or uploading an unverified proof does not convert the quote into an order.
The customer wallet shows the verified amount, advance remaining and full order balance across active orders. After the advance is complete, customers can keep submitting bank payments from the wallet until the full order balance reaches zero. A new complaint cannot be submitted while the customer has an outstanding wallet balance.

Results and receipts
Verified means the advance was accepted and a payment receipt number beginning with RC was issued. Submitted means checks or manual review are still pending. Rejected means the reason is shown on the order and the customer may submit corrected details. Never submit the same bank reference for two orders. A customer should contact support when the entered reference or amount is wrong and the proof is already awaiting review.`,
  },
  {
    title: 'Solar installation day and site readiness manual',
    type: 'manual',
    content: `Before the appointment
Keep the installation address and contact number current. Make sure an adult representative can provide access to the approved roof, inverter location, main distribution area and any agreed cable route. Clear ordinary household items from the work area without approaching existing electrical hazards. Keep children and pets away from the work zone.

What the technician confirms
The technician confirms safe access, roof condition, shading, equipment placement, cable routing and the visible electrical condition before work. A preliminary quotation can change only through the business's approved order process when the physical site differs from the estimate. The customer should not direct unqualified changes to protection devices or wiring.

During and after installation
Do not touch tools, open equipment or enter a restricted roof/work area. Ask the technician to explain the normal display, shutdown boundaries and monitoring access for the installed equipment. Completion records should include the installation notes and photos. The installation receipt and warranty appear after the job is marked completed. Report missing records through a Support Ticket rather than assuming coverage or completion.`,
  },
  {
    title: 'Safe inverter monitoring and error reporting manual',
    type: 'manual',
    content: `Safe observations
Read the inverter display or monitoring application without opening the inverter or touching wiring. Record the exact error code, warning text, indicator colour, time, weather and whether the problem repeats. Check whether the monitoring application itself says the device is offline; a communication outage does not always mean solar generation has stopped.

Low-risk checks
Confirm from a safe position that the inverter area is dry, uncovered and ventilated. Check the SolarCare portal for the installation status and previous service notes. Compare readings over similar sunny periods. Do not guess the meaning of a model-specific code: use the exact manufacturer manual for the installed model or provide the code to a qualified technician.

Stop and escalate
Do not remove covers, reset protection repeatedly, change inverter settings, disconnect plugs, touch cables or bypass an isolator. Sparks, smoke, burning smell, shock, melted wiring, water near electrical equipment, swelling or unusual heat require immediate safety escalation. Keep away, switch off only through a clearly labelled accessible control when this can be done without approaching danger, and contact emergency services for immediate danger.`,
  },
  {
    title: 'Low solar generation troubleshooting guide',
    type: 'guide',
    content: `First compare like with like
Solar output changes with cloud, haze, temperature, shade, dust, season and available daylight. Compare the same time of day on similar clear days. A single lower reading is not proof of a fault. Use energy in kWh for a full-day comparison and power in kW for an instant reading; do not mix the two.

Safe information to collect
Note the date, weather, daily generation, recent normal generation, any monitoring gaps and visible shade or heavy dirt seen from ground level. Record inverter warnings exactly. Confirm whether only the phone application is offline or the inverter display also reports a problem. Do not climb onto the roof or touch panels and wiring.

When support is needed
Create a Support Ticket when the drop continues across comparable clear days, the inverter repeatedly shuts down, an error persists, panels appear damaged, or generation is zero during normal sunny hours. Include screenshots of the monitoring graph and the exact error code when available. A technician must inspect physical faults; the assistant must not claim a definite failed component from generation figures alone.`,
  },
  {
    title: 'No solar power safe checklist',
    type: 'guide',
    content: `Clarify the symptom
Determine whether the home has no grid power, the solar system shows no generation, the monitoring application is offline, or backed-up loads are not working. These are different situations. Record the time, weather, grid availability, inverter display message and which loads are affected.

Checks that do not require electrical access
Look at the inverter display or application from the normal user position. Confirm whether the issue occurs only at night, during a grid outage or during poor weather. Check the customer portal for an open service visit. Do not open a distribution board, remove an inverter cover, handle solar connectors, operate an unlabelled switch or repeatedly reset a breaker.

Escalation
If there is a persistent error, repeated shutdown or no daytime generation on a clear day, create a Support Ticket with the exact display message. Sparks, smoke, burning smell, shock, unusual heat, water intrusion or damaged wiring are urgent safety issues: keep away and request qualified help. Battery-backup behavior depends on the installed design and manufacturer settings, so the assistant must not promise that every circuit will remain powered during an outage.`,
  },
  {
    title: 'Solar panel care and cleaning manual',
    type: 'manual',
    content: `Routine observation
Inspect panels only from a safe ground-level location. Look for obvious shade changes, heavy dust, bird droppings, leaves or visible damage. Use monitoring trends to decide whether professional cleaning or inspection is justified. Normal dust and weather can change output gradually.

Cleaning boundaries
SolarCare customers should arrange trained cleaning when panels are difficult to reach, mounted on a roof, close to electrical hazards or visibly damaged. Do not climb onto a roof, walk on panels, use abrasive tools, direct unsafe high-pressure water at electrical parts, or clean during dangerous weather. Never touch cables, connectors or broken glass.

Damage and severe weather
After hail, strong wind or debris impact, observe only from a safe distance and record visible damage. Isolate the area from people when glass, frames or wiring appear damaged. Create a Support Ticket with safe-distance photos. A technician should confirm structural and electrical safety before the system returns to normal use.`,
  },
  {
    title: 'Solar battery safety and care manual',
    type: 'manual',
    content: `General care
Only use the battery within the installed system and manufacturer instructions. Keep its area dry, ventilated, unobstructed and protected from unauthorised access. Do not place objects on the enclosure. Monitoring values such as state of charge are estimates and can vary with load, temperature, system settings and battery condition.

Customer-safe observations
Record the displayed state of charge, warning text, outage time and which backed-up loads were operating. Unexpectedly short backup time can result from load, settings, temperature, communication issues or battery condition; it cannot be diagnosed from one number alone. Do not change protected settings or add loads based only on an assistant response.

Immediate escalation
Do not open, move, puncture, disconnect or repair a battery. Swelling, leakage, hissing, smoke, burning smell, unusual heat, impact damage or water exposure require urgent isolation of the area and qualified support. Avoid touching the battery or nearby wiring. For fire, smoke or immediate danger, leave the area and contact local emergency services.`,
  },
  {
    title: 'Net metering, generation and electricity bill FAQ',
    type: 'faq',
    content: `Generation is not the same as bill credit
Solar generation is the energy produced by the system. Household self-consumption is energy used directly while it is generated. Export is excess energy sent to the grid when the approved metering arrangement supports it. Import is energy taken from the grid. The electricity bill depends on imports, exports, tariff rules, taxes, fixed charges, billing dates and the applicable utility arrangement.

Why estimates and bills differ
SolarCare savings figures are preliminary estimates based on entered usage and configured assumptions. Weather, shade, downtime, consumption timing, tariff changes and metering treatment affect the result. The assistant must not guarantee a bill reduction percentage or interpret a utility rule that is not present in approved current documentation.

What to collect for a billing question
Provide the billing period, meter readings shown on the bill, total imported/exported units when listed, solar monitoring generation for the same period and a redacted bill image. Hide identity numbers, bank details, QR codes and other unnecessary personal information. Billing disputes and account corrections require the utility or SolarCare support team; a technician is needed only when there is evidence of a physical metering or system fault.`,
  },
  {
    title: 'Support ticket and technician visit manual',
    type: 'manual',
    content: `Creating a useful ticket
Choose the related order and the closest problem category. Describe what is wrong, when it started, whether it is constant or intermittent, the exact error text, weather conditions and safe steps already tried. Add photos only when they can be taken without approaching electrical or roof hazards.

Ticket and visit flow
SolarCare checks for an existing related open ticket to avoid duplicates. Safety cases receive high priority and require a technician visit. Other cases may be answered remotely or scheduled after review. The customer can follow messages, appointment details and status in Support Tickets. A service record is added after a completed visit.

Assistant handoff
The assistant may prepare a handoff, but it creates or links a ticket only after the signed-in customer confirms and selects an owned order. The assistant must never claim that a ticket, visit or technician assignment exists before the portal returns a ticket number or appointment. For immediate fire, smoke or shock danger, emergency action takes priority over waiting for a ticket response.`,
  },
  {
    title: 'SolarCare packages, pricing and estimator guide',
    type: 'manual',
    content: `Standard solar packages
SolarCare offers five standard packages on the Packages page: Starter 3 kW (on-grid, 6 x 585 W Tier-1 N-type bifacial panels, 3 kW on-grid inverter, net-metering ready), Home 5 kW (hybrid, 9 panels, 6 kW hybrid inverter, 5 kWh LiFePO4 battery), Family 8 kW (hybrid, 14 panels, 8 kW hybrid inverter, 5 kWh LiFePO4 battery), Premium 10 kW (hybrid, 18 panels, 10 kW hybrid inverter, 10 kWh LiFePO4 battery) and Commercial 15 kW (three-phase on-grid, 26 panels, 15 kW inverter). Live PKR prices come from the active catalog or estimator settings and must never be guessed from memory.

Custom estimator sizing
The Smart Requirement Form on the Get Estimate page calculates a component-based system from monthly electricity units, property type, roof area, ACs, fans, appliances and optional budget. Needed kW is the larger of daily energy demand (monthly units divided by 30, divided by 5 peak sun hours at 0.8 efficiency) and diversified appliance load (60% diversity). Panel count is rounded up to whole 585 W panels, paired with standard 3, 5, 8, 10 or 12 kW hybrid inverters (or a dual-inverter pair up to 24 kW) with up to 1.10 DC-to-AC ratio, and capped by available roof space (about 70 sq ft per kW).

Estimate cards and site inspection
Without a budget, the estimator shows Full coverage and, when a smaller inverter still covers at least 85% of monthly units and saves at least 10%, a Best value option. With a budget, it shows Full coverage if affordable or Best within your budget. All estimates and savings are preliminary and subject to physical site inspection, shading, wiring condition and actual electricity tariff or net-metering rules.`,
  },
  {
    title: 'Solar system sizing, on-grid vs hybrid and load guide',
    type: 'guide',
    content: `On-grid vs hybrid solar systems
On-grid systems (such as Starter 3 kW and Commercial 15 kW) feed solar power to daytime household loads and export surplus electricity when net metering is active. Because they have no battery and follow anti-islanding protection, an on-grid system automatically shuts down during a WAPDA/grid outage. Hybrid systems (such as Home 5 kW, Family 8 kW and Premium 10 kW) include a hybrid inverter and LiFePO4 battery so selected backup loads can keep running during load-shedding while still supporting grid export.

Typical appliance load assumptions
SolarCare's estimator assumes about 1.5 kW running power per 1.5-ton inverter AC and 0.08 kW per ceiling fan, with 60% of connected load running simultaneously on average. Heavy heating or motor loads such as electric geysers, irons, water pumps and microwaves draw high instantaneous power and quickly drain battery backup if connected to backup circuits.

Backup duration and shading factors
Battery backup time depends on battery capacity (kWh), depth of discharge, battery condition and the wattage of active backup loads. Roof shading from nearby walls, water tanks or trees, high panel temperature, tilt angle and dust reduce actual generation compared to ideal peak sun hours.`,
  },
  {
    title: 'Scheduling, technician assignment and service visit guide',
    type: 'manual',
    content: `Installation scheduling
Once an order's advance payment is verified, SolarCare checks inventory availability for every panel, inverter, battery, mounting structure, cable and protection component. The scheduling engine automatically assigns the best available technician, prioritising the customer's preferred date, service-area match, required skills, working hours, leave days, daily job limits and workload. Standard installations are scheduled as 6-hour appointments. If stock is short or no qualified technician has a free slot, the order stays in the admin scheduling queue and the admin is notified.

Service visits and automatic safety booking
Service visits for support tickets are scheduled as 3-hour appointments using the complaint category's required skills. Safety-related tickets and urgent bot escalations needing a technician are automatically assigned the highest-scoring eligible technician's earliest free slot when available.

Confirming or rescheduling a visit
When a service visit is booked, the customer can open the ticket in Support Tickets and either confirm the proposed time or choose a different date and time window. SolarCare checks qualified technicians' working days, leave, daily limits and existing jobs immediately. If one is free, the visit is assigned or moved automatically and the customer and technician are notified. If nobody is free on that date and time, the customer is asked to select another option. Administrators can still reassign or move appointments when needed.`,
  },
  {
    title: 'SolarCare service areas, office hours and contact guide',
    type: 'faq',
    content: `Service areas
SolarCare installs and services residential and commercial solar systems in Lahore, including Gulberg, DHA, Model Town, Garden Town, Cantt, Johar Town, Wapda Town, Bahria Town, Township and Valencia. Availability in nearby sectors is confirmed during site inspection and scheduling.

Customer office location and hours
The SolarCare Customer Office is located at Office 12, First Floor, Block H-3, Main Boulevard, Johar Town, Lahore. Office working hours are Monday to Saturday, 9:00 am to 6:00 pm (closed on Sundays and public holidays). Customers can view directions and the map on the Visit Us page inside the customer portal.

Planning a visit and contacting support
Walk-ins are welcome, though messaging SolarCare support first on the configured WhatsApp number helps ensure the right advisor or engineer is available. Customers visiting about an issue should bring their latest electricity bill, order or quote reference, receipt or warranty details, and only safe-distance photos. Never bring damaged or hazardous electrical equipment to the office; report electrical hazards through Support Tickets.`,
  },
  {
    title: 'SolarCare receipts, service history and reviews guide',
    type: 'faq',
    content: `Digital receipts and warranty certificates
SolarCare issues two types of digital receipts in the Receipts section of the customer portal: payment receipts starting with RC- (issued when an advance payment is verified) and installation receipts starting with IR- (issued when the technician marks the installation completed). Both receipts and the activated Warranty certificate have printable paper views that can be saved as PDF or printed directly.

Tracking service history
The Service History page shows a chronological record per order, starting with the completed installation (equipment, technician, notes and installation photos) followed by every completed service visit and resolution note.

Rating installations and service visits
After an installation or service visit is marked completed, the customer can submit a 1 to 5 star rating and written review once per completed job on the Reviews page. Customer star ratings are never altered; SolarCare uses automated sentiment and theme summaries only to help improve technician quality and service.`,
  },
  {
    title: 'Common solar and inverter symptoms safe triage guide',
    type: 'guide',
    content: `Grid outage vs system fault vs offline app
If backup lights or outlets stay off during load-shedding on an on-grid system, that is normal anti-islanding protection because on-grid systems require grid reference voltage. On a hybrid system, check from the normal user position whether the Wi-Fi monitoring app simply shows "offline" due to home internet issues while the inverter screen itself is still generating power normally.

Normal afternoon heat vs electrical hazard
Inverters naturally feel warm and may gently reduce output (thermal derating) during peak summer heat if ventilation is restricted. Keep the area clear and shaded without covering vents. By contrast, a burning smell, smoke, sparks, melted insulation, buzzing arcing sounds, water intrusion or repeated breaker tripping are electrical hazards requiring immediate isolation and a Support Ticket.

Information to share before creating a ticket
For low output, compare kWh energy across clear sunny days of the same season rather than cloudy or hazy days. For error codes or battery drain, note the exact code on the inverter display, inverter model, time of day, weather, grid state and which loads were running. Never open covers, climb onto the roof or touch DC/AC connectors.`,
  },
];

// Normalises extracted text while keeping paragraph boundaries useful for retrieval.
export function normaliseKnowledgeText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Splits text at paragraph/sentence boundaries with a small overlap for context continuity.
export function chunkKnowledgeText(text) {
  const clean = normaliseKnowledgeText(text);
  if (!clean) return [];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + MAX_CHUNK_CHARS, clean.length);
    if (end < clean.length) {
      const paragraph = clean.lastIndexOf('\n\n', end);
      const sentence = clean.lastIndexOf('. ', end);
      const boundary = Math.max(paragraph > start + 700 ? paragraph : -1, sentence > start + 700 ? sentence + 1 : -1);
      if (boundary > start) end = boundary;
    }
    const chunk = clean.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

// Extracts searchable text from a PDF, TXT or Markdown upload held in memory.
export async function extractKnowledgeFile(file) {
  if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
    const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
    try {
      const result = await parser.getText();
      return normaliseKnowledgeText(result.text);
    } finally {
      await parser.destroy();
    }
  }
  return normaliseKnowledgeText(file.buffer.toString('utf8'));
}

// Replaces a document's chunks only after every new embedding has been created successfully.
export async function indexKnowledgeDocument(doc, content = doc.content) {
  const clean = normaliseKnowledgeText(content);
  const chunks = chunkKnowledgeText(clean);
  if (clean.length < 80 || !chunks.length) throw new Error('Document needs at least 80 characters of useful text');

  doc.content = clean;
  doc.characterCount = clean.length;
  doc.status = 'processing';
  doc.error = undefined;
  await doc.save();

  try {
    const indexed = [];
    for (let index = 0; index < chunks.length; index += 1) {
      const embedding = await embedText(`${doc.title}\n\n${chunks[index]}`, 'RETRIEVAL_DOCUMENT');
      indexed.push({ doc: doc._id, index, text: chunks[index], embedding });
    }
    await KnowledgeChunk.deleteMany({ doc: doc._id });
    await KnowledgeChunk.insertMany(indexed);
    doc.chunkCount = indexed.length;
    doc.status = 'indexed';
    doc.error = undefined;
    await doc.save();
    clearKnowledgeCache();
    return doc;
  } catch (error) {
    doc.status = 'failed';
    doc.error = String(error.message || error).slice(0, 500);
    await doc.save().catch(() => {});
    clearKnowledgeCache();
    throw error;
  }
}

// Creates missing starter manuals and re-indexes changed or previously failed starter content.
export async function syncStarterDocuments(uploadedBy) {
  const existing = await KnowledgeDoc.find({ title: { $in: STARTER_DOCUMENTS.map((doc) => doc.title) } }).select('+content');
  const existingByTitle = new Map(existing.map((doc) => [doc.title, doc]));
  const created = [];
  const updated = [];
  const unchanged = [];
  const failed = [];

  for (const starter of STARTER_DOCUMENTS) {
    let document = existingByTitle.get(starter.title);
    const isUnchanged = document
      && document.type === starter.type
      && normaliseKnowledgeText(document.content) === normaliseKnowledgeText(starter.content)
      && document.status === 'indexed';
    if (isUnchanged) {
      unchanged.push(starter.title);
      continue;
    }
    if (document) document.set({ type: starter.type, sourceKind: 'starter', content: starter.content, uploadedBy });
    else document = await KnowledgeDoc.create({ ...starter, sourceKind: 'starter', content: starter.content, uploadedBy });

    try {
      await indexKnowledgeDocument(document, starter.content);
      const record = { id: document._id, title: document.title, chunks: document.chunkCount };
      if (existingByTitle.has(starter.title)) updated.push(record);
      else created.push(record);
    } catch (error) {
      failed.push({ id: document._id, title: document.title, error: error.message });
    }
  }
  return { created, updated, unchanged, failed };
}

// Cosine similarity for the Node fallback when an Atlas Vector Search index is unavailable.
function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
}

// All passages with their vectors, kept in memory for 5 minutes: the database is far from the backend
// and every chat question needs them. Cleared when a document is indexed or deleted.
const CHUNK_CACHE_MS = 5 * 60000;
let chunkCache = null;
export function clearKnowledgeCache() {
  chunkCache = null;
}
function loadChunks() {
  if (!chunkCache || Date.now() - chunkCache.at > CHUNK_CACHE_MS) {
    const entry = { at: Date.now(), chunks: KnowledgeChunk.find().select('+embedding').populate('doc', 'title type sourceUrl status').lean().exec() };
    entry.chunks.catch(() => { if (chunkCache === entry) chunkCache = null; });
    chunkCache = entry;
  }
  return chunkCache.chunks;
}

// Returns the most relevant indexed passages; this same function will feed the chatbot.
export async function searchKnowledge(query, limit = 5) {
  const [queryEmbedding, chunks] = await Promise.all([embedText(query, 'RETRIEVAL_QUERY'), loadChunks()]);
  return chunks
    .filter((chunk) => chunk.doc?.status === 'indexed' && chunk.embedding?.length)
    .map((chunk) => ({
      chunkId: chunk._id,
      text: chunk.text,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
      document: { id: chunk.doc._id, title: chunk.doc.title, type: chunk.doc.type, sourceUrl: chunk.doc.sourceUrl },
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((result) => ({ ...result, score: Math.round(result.score * 1000) / 1000 }));
}

// Keyword retrieval fallback used when the embedding service is temporarily unavailable.
export async function searchKnowledgeLexical(query, limit = 6) {
  const words = [...new Set(String(query).toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((word) => !LEXICAL_STOP_WORDS.has(word));
  if (!words.length) return [];
  const chunks = await loadChunks();
  return chunks
    .filter((chunk) => chunk.doc?.status === 'indexed')
    .map((chunk) => {
      const titleLower = chunk.doc.title.toLowerCase();
      const bodyLower = chunk.text.toLowerCase();
      const bodyMatches = words.filter((word) => bodyLower.includes(word)).length;
      const titleMatches = words.filter((word) => titleLower.includes(word)).length;
      const score = Math.min(1, (bodyMatches + titleMatches * 0.5) / words.length);
      return {
        chunkId: chunk._id,
        text: chunk.text,
        score,
        document: { id: chunk.doc._id, title: chunk.doc.title, type: chunk.doc.type, sourceUrl: chunk.doc.sourceUrl },
      };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((result) => ({ ...result, score: Math.round(result.score * 1000) / 1000 }));
}

// Combines semantic and keyword retrieval so exact codes/terms and natural-language questions both work.
export async function searchKnowledgeHybrid(query, limit = 6) {
  const [semanticResult, lexicalResult] = await Promise.allSettled([
    searchKnowledge(query, Math.max(limit * 2, 10)),
    searchKnowledgeLexical(query, Math.max(limit * 2, 10)),
  ]);
  if (semanticResult.status === 'rejected' && lexicalResult.status === 'rejected') throw semanticResult.reason;

  const merged = new Map();
  for (const item of semanticResult.status === 'fulfilled' ? semanticResult.value : []) {
    merged.set(String(item.chunkId), { ...item, semanticScore: item.score, lexicalScore: 0 });
  }
  for (const item of lexicalResult.status === 'fulfilled' ? lexicalResult.value : []) {
    const key = String(item.chunkId);
    const current = merged.get(key);
    merged.set(key, current ? { ...current, lexicalScore: item.score } : { ...item, semanticScore: 0, lexicalScore: item.score });
  }

  return [...merged.values()]
    .map((item) => ({
      ...item,
      score: Math.round((item.semanticScore + item.lexicalScore * 0.3) * 1000) / 1000,
    }))
    .filter((item) => item.semanticScore >= 0.62 || item.lexicalScore >= 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
