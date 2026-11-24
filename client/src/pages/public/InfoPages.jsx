// Public interface: the About, FAQ and Contact pages, plus the shared content they use
// ("how it works" steps, FAQ list, contact cards). The home page reuses these pieces too.
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BarChart3, Calculator, ChevronDown, ClipboardCheck, Clock, LifeBuoy, MapPin, MessageCircle, Wrench } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatPhone } from '../../lib/format.js';

// "How it works" — the five stages from the project proposal.
export const HOW_IT_WORKS = [
  { icon: Calculator, title: 'Assess', text: 'Enter your monthly units and appliances in the Smart Requirement Form and get a recommended system size and approximate price.' },
  { icon: ClipboardCheck, title: 'Quote & Order', text: 'Save your quote, choose your installation address and preferred date, and get a unique order ID instantly.' },
  { icon: Wrench, title: 'Verify & Install', text: 'Submit your advance payment proof. Once verified, the right technician is scheduled and you can track every step.' },
  { icon: LifeBuoy, title: 'Support & Service', text: 'AI support on the website and WhatsApp, complaint tickets, service visits and your warranty — all in one place.' },
  { icon: BarChart3, title: 'Retain & Analyze', text: 'Maintenance reminders, feedback after every visit, and analytics that keep our service improving.' },
];

// FAQ questions and answers; `advance` comes from the admin settings.
export function faqItems(advance = 30) {
  return [
    {
      q: 'How accurate is the online estimate?',
      a: 'The estimate uses your monthly units, appliances and roof area to recommend a system size and an approximate price. It is preliminary — the final design and price are confirmed after a free site inspection.',
    },
    {
      q: 'How much advance payment is needed?',
      a: `An advance of ${advance}% of the package price confirms your order. You pay by bank transfer, then submit the transaction reference and a screenshot in your account. Our team verifies it and you get an email confirmation.`,
    },
    {
      q: 'What is the difference between on-grid and hybrid systems?',
      a: 'On-grid systems feed your home and the grid during the day but have no battery. Hybrid systems include a lithium battery, so essential loads keep running during load-shedding.',
    },
    {
      q: 'What warranty do I get?',
      a: 'Each package lists its warranty: typically 10 years on panels, 5 years on the inverter and 1 year on installation work. Your warranty becomes active in your account as soon as the installation is completed.',
    },
    {
      q: 'Can you help with net-metering?',
      a: 'Yes. All our packages are net-metering ready, and we guide you through the application with your electricity distribution company.',
    },
    {
      q: 'What if my system has a problem?',
      a: 'Ask the SolarCare assistant on the website or WhatsApp. It suggests safe checks only — anything involving wiring, sparks, burning smells or inverter faults goes straight to a technician visit.',
    },
  ];
}

// Accordion list of questions; one answer open at a time.
export function FaqList({ items }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="space-y-3">
      {items.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.q} className="card p-0">
            <button type="button" className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}>
              <span className="font-display font-semibold text-white">{item.q}</span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-mist-400 transition ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && <p className="px-6 pb-5 text-sm leading-relaxed text-mist-300">{item.a}</p>}
          </div>
        );
      })}
    </div>
  );
}

// Contact cards: WhatsApp (from settings), service area and working hours.
export function ContactCards({ whatsapp }) {
  const cards = [
    {
      icon: MessageCircle,
      title: 'WhatsApp support',
      body: whatsapp ? (
        <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="font-semibold text-leaf-fg hover:underline">
          {formatPhone(whatsapp)}
        </a>
      ) : (
        'Number coming soon'
      ),
      note: 'Order updates, questions and support.',
    },
    { icon: MapPin, title: 'Service area', body: 'Lahore and surroundings', note: 'Homes, shops, offices and small factories.' },
    { icon: Clock, title: 'Working hours', body: 'Mon – Sat, 9:00 am – 6:00 pm', note: 'The AI assistant answers 24/7.' },
  ];
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {cards.map(({ icon: Icon, title, body, note }) => (
        <div key={title} className="card">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg">
            <Icon className="h-5 w-5" />
          </div>
          <h3 className="mt-4 font-semibold">{title}</h3>
          <p className="mt-1.5 text-mist-100">{body}</p>
          <p className="mt-1 text-sm text-mist-400">{note}</p>
        </div>
      ))}
    </div>
  );
}

// /about — who we are and the five service stages.
export function About() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
      <p className="label-caps">About us</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">About SolarCare</h1>
      <div className="mt-6 space-y-4 text-lg text-mist-300">
        <p>
          SolarCare installs and looks after solar systems for homes and businesses in Lahore. We built SolarCare AI so that every
          customer can see exactly where their order stands — from the first estimate to years of service.
        </p>
        <p>
          Quotes, payments, technician visits, warranty and support live in one place, with instant email and WhatsApp updates and an
          AI assistant that knows your system.
        </p>
      </div>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {HOW_IT_WORKS.map(({ icon: Icon, title }) => (
          <div key={title} className="card flex items-center gap-3 p-4">
            <Icon className="h-5 w-5 shrink-0 text-solar-fg" />
            <span className="text-sm font-semibold text-white">{title}</span>
          </div>
        ))}
      </div>
      <p className="mt-12 text-sm text-mist-500">
        SolarCare AI is a Web Technologies project at COMSATS University Islamabad, Lahore Campus, by Syed Muhammad Ahmed and Sheikh
        Mehdi Raza.
      </p>
      <Link to="/estimate" className="btn-primary mt-8">
        Get your estimate <ArrowRight className="h-4 w-4" />
      </Link>
    </section>
  );
}

// /faq — frequently asked questions.
export function Faq() {
  const settings = useApiData('/settings/public');
  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <p className="label-caps">Questions</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">Frequently asked questions</h1>
      <p className="mt-5 text-mist-300">Answers about estimates, payments, warranty, net-metering and support.</p>
      <div className="mt-10">
        <FaqList items={faqItems(settings.data?.settings?.advancePaymentPercent ?? 30)} />
      </div>
    </section>
  );
}

// /contact — contact details.
export function Contact() {
  const settings = useApiData('/settings/public');
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <p className="label-caps">Get in touch</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">Contact us</h1>
      <p className="mt-5 max-w-2xl text-mist-300">
        Message us on WhatsApp for questions about packages, your order or your system. For quick answers, use the SolarCare
        assistant at the bottom right of every page.
      </p>
      <div className="mt-10">
        <ContactCards whatsapp={settings.data?.settings?.supportWhatsapp} />
      </div>
    </section>
  );
}
