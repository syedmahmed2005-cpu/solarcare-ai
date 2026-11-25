// Public home page: hero (as on the proposal cover) and the sections the navbar scrolls to:
// #about, #how-it-works, packages preview, estimate call-to-action, #faq and #contact.
// Old /about, /faq and /contact URLs redirect here (see App.jsx).
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  ArrowRight, BarChart3, BellRing, Bot, Calculator, ChevronDown, ClipboardCheck, Clock, LayoutList, LifeBuoy, MapPin,
  MessageCircle, Wrench,
} from 'lucide-react';
import { LogoMark, Wordmark } from '../../components/Logo.jsx';
import PackageCard from '../../components/PackageCard.jsx';
import { LoadingState, ErrorState } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';
import { formatPhone } from '../../lib/format.js';
import { scrollToSection } from '../../config/navigation.js';

// "How it works" — the five stages from the project proposal.
const HOW_IT_WORKS = [
  { icon: Calculator, title: 'Assess', text: 'Enter your monthly units and appliances in the Smart Requirement Form and get a recommended system size and approximate price.' },
  { icon: ClipboardCheck, title: 'Quote & Order', text: 'Save your quote, choose your installation address and preferred date, and get a unique order ID instantly.' },
  { icon: Wrench, title: 'Verify & Install', text: 'Submit your advance payment proof. Once verified, the right technician is scheduled and you can track every step.' },
  { icon: LifeBuoy, title: 'Support & Service', text: 'AI support on the website and WhatsApp, complaint tickets, service visits and your warranty — all in one place.' },
  { icon: BarChart3, title: 'Retain & Analyze', text: 'Maintenance reminders, feedback after every visit, and analytics that keep our service improving.' },
];

// Short highlights shown next to the About text.
const ABOUT_POINTS = [
  { icon: MapPin, title: 'Local team', text: 'Installation and service across Lahore for homes and businesses.' },
  { icon: LayoutList, title: 'One place', text: 'Quotes, payments, visits, warranty and support in your account.' },
  { icon: BellRing, title: 'Instant updates', text: 'Email and WhatsApp messages at every step of your order.' },
  { icon: Bot, title: 'AI assistant', text: 'Answers questions about your own system, day and night.' },
];

// FAQ questions and answers; `advance` comes from the admin settings.
function faqItems(advance = 30) {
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

// Label + heading + text used at the top of each home page section.
function SectionHeading({ label, title, text }) {
  return (
    <div className="max-w-2xl">
      <p className="label-caps">{label}</p>
      <h2 className="accent-underline mt-3 text-3xl font-semibold">{title}</h2>
      {text && <p className="mt-5 text-mist-300">{text}</p>}
    </div>
  );
}

// Accordion list of questions; one answer open at a time.
function FaqList({ items }) {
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
function ContactCards({ whatsapp }) {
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

// Loads packages and public settings and renders all home sections.
export default function Home() {
  const packages = useApiData('/packages');
  const settings = useApiData('/settings/public');
  const advance = settings.data?.settings?.advancePaymentPercent ?? 30;
  const { hash, key } = useLocation();
  const target = hash.slice(1);

  // When the page opens: scroll to the section in the URL (/#faq), or start at the top.
  useEffect(() => {
    if (target) scrollToSection(target);
    else window.scrollTo(0, 0);
  }, [target, key]);

  // Packages arrive after the first paint and push later sections down, so scroll again once they are in.
  useEffect(() => {
    if (target && !packages.loading) scrollToSection(target);
  }, [target, packages.loading]);

  return (
    <>
      {/* Hero, styled after the proposal cover */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-28">
          <div>
            <p className="label-caps">Intelligent Solar Solutions</p>
            <h1 className="mt-5 text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
              Clean power for your home,
              <span className="block text-gradient-solar">cared for end to end.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-mist-300">
              From the first estimate to installation and years of service — SolarCare automates every step so you always
              know what&apos;s happening with your solar system.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/estimate" className="btn-primary px-6 py-3 text-base">
                Get a free estimate <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/packages" className="btn-ghost px-6 py-3 text-base">View packages</Link>
            </div>
            <p className="mt-4 text-xs text-mist-500">Estimates are preliminary and subject to site inspection.</p>
          </div>

          <div className="relative mx-auto flex aspect-square w-full max-w-md items-center justify-center">
            <div className="absolute inset-6 rounded-full bg-solar-500/10 blur-3xl" />
            <div className="absolute inset-0 rounded-full border border-white/5" />
            <div className="absolute inset-10 rounded-full border border-leaf-500/15" />
            <div className="relative flex flex-col items-center text-center">
              <LogoMark className="h-40 w-40 drop-shadow-[0_0_40px_rgba(245,158,11,0.25)]" />
              <Wordmark className="mt-6 text-5xl" />
              <span className="mt-3 h-0.5 w-20 rounded-full bg-linear-to-r from-leaf-500 to-leaf-600" />
              <p className="mt-4 max-w-xs text-sm text-mist-400">Intelligent Solar Solutions for a Sustainable Tomorrow</p>
            </div>
          </div>
        </div>
      </section>

      {/* About */}
      <section id="about" className="scroll-mt-20 border-t border-white/5">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <SectionHeading label="About us" title="About SolarCare" />
            <div className="mt-6 space-y-4 text-mist-300">
              <p>
                SolarCare installs and looks after solar systems for homes and businesses in Lahore. We built SolarCare AI so that
                every customer can see exactly where their order stands — from the first estimate to years of service.
              </p>
              <p>
                Quotes, payments, technician visits, warranty and support live in one place, with instant email and WhatsApp
                updates and an AI assistant that knows your system.
              </p>
            </div>
            <p className="mt-8 text-sm text-mist-500">
              SolarCare AI is a Web Technologies project at COMSATS University Islamabad, Lahore Campus, by Syed Muhammad Ahmed
              and Sheikh Mehdi Raza.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {ABOUT_POINTS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="card p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-mist-400">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 border-y border-white/5 bg-navy-950/40">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading label="How it works" title="Five steps, one connected service" />
          <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {HOW_IT_WORKS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="card p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-solar-500/10 text-solar-fg">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-display text-2xl font-bold text-white/10">0{i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-mist-400">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Packages preview (the navbar's Packages link opens the full /packages page) */}
      <section id="packages-preview" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading label="Packages" title="Solar systems for every home and business" text="Standard packages from 3 to 15 kW. Not sure which one fits? The estimator recommends one for you." />
          <Link to="/packages" className="btn-ghost shrink-0">
            Compare all packages <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-12">
          {packages.loading && <LoadingState label="Loading packages…" />}
          {packages.error && <ErrorState error={packages.error} onRetry={packages.reload} />}
          {packages.data && (
            <div className="grid gap-5 md:grid-cols-3">
              {packages.data.packages.slice(0, 3).map((p) => (
                <PackageCard key={p._id} pkg={p} compact highlight={p.capacityKw === 5} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Estimate call to action */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="card flex flex-col items-start justify-between gap-6 bg-linear-to-r from-navy-700/80 to-navy-800/80 p-10 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold">How big a system do you need?</h2>
            <p className="mt-2 text-mist-300">Answer a few questions and get a recommended size and approximate price in under a minute.</p>
          </div>
          <Link to="/estimate" className="btn-solar px-6 py-3 text-base">
            Start the estimate <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto grid max-w-7xl scroll-mt-20 gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
        <SectionHeading label="FAQ" title="Questions customers ask us" text="Can't find your answer? Ask the SolarCare assistant in the corner of the page." />
        <FaqList items={faqItems(advance)} />
      </section>

      {/* Contact */}
      <section id="contact" className="scroll-mt-20 border-t border-white/5 bg-navy-950/40">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading
            label="Contact"
            title="Talk to the SolarCare team"
            text="Message us on WhatsApp for questions about packages, your order or your system. For quick answers, use the SolarCare assistant at the bottom right of every page."
          />
          <div className="mt-10">
            <ContactCards whatsapp={settings.data?.settings?.supportWhatsapp} />
          </div>
        </div>
      </section>
    </>
  );
}
