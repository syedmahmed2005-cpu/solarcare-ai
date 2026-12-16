// Public home page: hero (as on the proposal cover) and the sections the navbar scrolls to:
// #about, #how-it-works, packages preview, estimate call-to-action, #faq and #contact.
// Old /about, /faq and /contact URLs redirect here (see App.jsx).
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  ArrowRight, BarChart3, BellRing, Bot, Calculator, ChevronDown, ClipboardCheck, Clock, Headphones, House,
  LayoutGrid, LayoutList, LifeBuoy, MapPin, MessageCircle, ShieldCheck, Sparkles, Wrench, Zap,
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
      a: `An advance of ${advance}% of the package price confirms your order. You pay by bank transfer, then submit the exact amount and a screenshot in your account. Our team verifies it and you get an email confirmation.`,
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
        <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="sc-tap font-semibold text-leaf-fg hover:underline">
          {formatPhone(whatsapp)}
        </a>
      ) : (
        'WhatsApp number will appear here when configured'
      ),
      note: 'Order updates, questions and support.',
    },
    { icon: MapPin, title: 'Service area', body: 'Lahore and surroundings', note: 'Homes, shops, offices and small factories.' },
    { icon: Clock, title: 'Working hours', body: 'Mon – Sat, 9:00 am – 6:00 pm', note: 'AI help is available anytime; our team replies during working hours.' },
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

// Lightweight, theme-aware solar home artwork. It is inline SVG, so the hero does not
// download a large raster image and every layer scales cleanly on wide and narrow screens.
function HeroSolarHome() {
  const panels = [
    [340, 222], [438, 203], [536, 184], [634, 165],
    [374, 272], [472, 253], [570, 234], [668, 215],
  ];
  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[68%] lg:block" aria-hidden="true">
      <div className="absolute right-[8%] top-[6%] h-[62%] w-[72%] rounded-full bg-leaf-500/12 blur-3xl light:bg-leaf-500/8" />
      <div className="absolute right-[14%] top-[11%] h-[48%] w-[56%] rounded-full border border-leaf-500/20 shadow-[0_0_70px_rgba(34,197,94,0.14)]" />
      <svg viewBox="0 0 1000 800" preserveAspectRatio="xMidYMid meet" className="absolute bottom-0 right-[-4%] h-[91%] w-[104%] overflow-visible drop-shadow-[0_28px_34px_rgba(0,0,0,0.3)]">
        <defs>
          <linearGradient id="hero-sky-arc" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#f59e0b" stopOpacity="0" />
            <stop offset="0.42" stopColor="#fbbf24" stopOpacity="0.9" />
            <stop offset="0.58" stopColor="#22c55e" stopOpacity="0.9" />
            <stop offset="1" stopColor="#22c55e" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hero-panel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#184d78" />
            <stop offset="0.55" stopColor="#0d3154" />
            <stop offset="1" stopColor="#071f38" />
          </linearGradient>
          <linearGradient id="hero-window" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fef3c7" />
            <stop offset="1" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id="hero-ground" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#064e3b" stopOpacity="0" />
            <stop offset="0.5" stopColor="#166534" stopOpacity="0.72" />
            <stop offset="1" stopColor="#052e16" stopOpacity="0.92" />
          </linearGradient>
          <filter id="hero-window-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="18" /></filter>
        </defs>

        <path d="M130 292 C315 44 735 26 932 270" fill="none" stroke="url(#hero-sky-arc)" strokeWidth="3" />
        <path d="M50 682 C260 616 715 612 1005 665 L1005 800 L0 800 Z" fill="url(#hero-ground)" />
        <ellipse cx="714" cy="671" rx="282" ry="55" fill="#000" opacity="0.25" />

        <g className="text-white">
          <path d="M312 390 L733 307 L926 434 L897 468 L720 372 L327 450 Z" className="fill-navy-700" stroke="currentColor" strokeOpacity="0.12" strokeWidth="2" />
          <path d="M362 426 L742 355 L873 429 L859 692 L360 692 Z" className="fill-navy-800" stroke="currentColor" strokeOpacity="0.1" strokeWidth="2" />
          <path d="M214 472 L450 422 L562 492 L546 692 L221 692 Z" className="fill-navy-800" stroke="currentColor" strokeOpacity="0.1" strokeWidth="2" />
          <path d="M194 468 L446 406 L584 488 L558 519 L442 453 L216 505 Z" className="fill-navy-700" />

          <g opacity="0.22" filter="url(#hero-window-glow)" fill="#f59e0b">
            <rect x="408" y="470" width="370" height="170" rx="8" />
            <rect x="258" y="519" width="230" height="118" rx="8" />
          </g>
          <g fill="url(#hero-window)" stroke="#fcd34d" strokeOpacity="0.4" strokeWidth="2">
            <rect x="411" y="475" width="105" height="165" rx="4" />
            <rect x="530" y="454" width="105" height="186" rx="4" />
            <rect x="649" y="432" width="116" height="208" rx="4" />
            <rect x="262" y="523" width="98" height="114" rx="4" />
            <rect x="372" y="501" width="98" height="136" rx="4" />
          </g>
          <g stroke="#0f172a" strokeWidth="7" opacity="0.72">
            <line x1="463" y1="476" x2="463" y2="640" /><line x1="582" y1="455" x2="582" y2="640" /><line x1="707" y1="433" x2="707" y2="640" />
            <line x1="311" y1="524" x2="311" y2="637" /><line x1="421" y1="502" x2="421" y2="637" />
          </g>

          <path d="M304 395 L727 311 L875 397 L438 486 Z" fill="#061c2c" stroke="#324b62" strokeWidth="5" />
          {panels.map(([x, y], index) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y}) skewY(-11) rotate(-1)`}>
              <rect width="92" height="64" rx="2" fill="url(#hero-panel)" stroke="#6aa1c7" strokeWidth="2" />
              <path d="M31 0 V64 M62 0 V64 M0 21 H92 M0 42 H92" fill="none" stroke="#91c7e9" strokeOpacity="0.55" strokeWidth="1" />
              {index === 1 && <path d="M5 5 L86 5" stroke="#fcd34d" strokeOpacity="0.55" strokeWidth="3" />}
            </g>
          ))}

          <g className="fill-leaf-600" opacity="0.85">
            <circle cx="226" cy="650" r="48" /><circle cx="270" cy="665" r="40" /><circle cx="842" cy="655" r="54" /><circle cx="900" cy="674" r="44" />
          </g>
          <g fill="#fbbf24">
            <rect x="324" y="641" width="8" height="44" rx="4" /><circle cx="328" cy="638" r="10" />
            <rect x="801" y="625" width="8" height="56" rx="4" /><circle cx="805" cy="622" r="10" />
          </g>
        </g>
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-32 bg-linear-to-t from-navy-900 via-navy-900/55 to-transparent" />
    </div>
  );
}

// Floating KPI badge used over the code-native hero scene. The copy avoids unverified customer-count claims.
function HeroStat({ icon: Icon, title, text, className = '' }) {
  return (
    <div className={`absolute z-20 hidden items-center gap-4 rounded-2xl border border-leaf-400/35 bg-[#071d17]/88 px-5 py-4 text-white shadow-[0_0_28px_rgba(34,197,94,0.18)] backdrop-blur-xl light:border-navy-600 light:bg-navy-800/95 light:shadow-[0_14px_36px_rgba(15,23,42,0.12),0_0_22px_rgba(34,197,94,0.08)] lg:flex ${className}`}>
      <Icon className="h-8 w-8 shrink-0 text-leaf-400" />
      <div><p className="font-display text-xl font-semibold text-white">{title}</p><p className="text-sm text-mist-300 light:text-mist-400">{text}</p></div>
    </div>
  );
}

// Code-native dashboard overlay: illustrative output, not a live monitoring claim.
function HeroEnergyPanel() {
  return (
    <div className="absolute bottom-8 right-4 z-20 hidden w-[min(48rem,calc(53vw-5rem))] rounded-3xl border border-leaf-400/40 bg-[#061d17]/90 p-5 text-white shadow-[0_18px_70px_rgba(0,0,0,0.5),0_0_35px_rgba(34,197,94,0.18)] backdrop-blur-xl light:border-navy-600 light:bg-navy-800/96 light:shadow-[0_20px_55px_rgba(15,23,42,0.14),0_0_30px_rgba(34,197,94,0.08)] xl:block">
      <div className="flex items-center gap-3 border-b border-white/10 pb-3 light:border-navy-600">
        <LayoutGrid className="h-6 w-6 text-leaf-400" />
        <p className="font-display font-semibold text-white">Your home solar</p>
        <span className="rounded-full border border-leaf-400/25 bg-leaf-400/10 px-2 py-0.5 text-xs font-medium text-leaf-fg">Illustrative preview</span>
      </div>
      <div className="mt-4 grid grid-cols-[1.55fr_0.8fr] gap-4">
        <div className="rounded-2xl border border-white/10 bg-black/15 p-4 light:border-navy-600 light:bg-navy-950">
          <p className="text-sm text-mist-300">Estimated daily generation</p>
          <p className="mt-1 font-display text-3xl font-semibold text-white"><span className="text-leaf-fg">28.4</span> kWh</p>
          <svg viewBox="0 0 480 92" role="img" aria-label="Illustrative daytime solar generation curve" className="mt-2 h-24 w-full overflow-visible">
            <defs><linearGradient id="hero-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22c55e" stopOpacity="0.58" /><stop offset="1" stopColor="#22c55e" stopOpacity="0" /></linearGradient></defs>
            <path d="M0 78 C55 72 80 57 132 55 S205 48 238 24 S300 6 340 36 S418 56 480 39 L480 92 L0 92 Z" fill="url(#hero-chart-fill)" />
            <path d="M0 78 C55 72 80 57 132 55 S205 48 238 24 S300 6 340 36 S418 56 480 39" fill="none" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" />
            <circle cx="278" cy="14" r="5" fill="#4ade80" stroke="white" strokeWidth="2" />
          </svg>
          <div className="flex justify-between text-xs text-mist-400"><span>6 AM</span><span>9 AM</span><span>12 PM</span><span>3 PM</span><span>6 PM</span></div>
        </div>
        <div className="flex items-center justify-center gap-4 rounded-2xl border border-white/10 bg-black/15 p-4 max-2xl:flex-col max-2xl:gap-3 max-2xl:text-center light:border-navy-600 light:bg-navy-950">
          <div className="grid h-24 w-24 shrink-0 place-items-center rounded-full bg-[conic-gradient(#a3e635_0_18%,#22c55e_18%_70%,rgba(255,255,255,0.08)_70%)] p-3 shadow-[0_0_24px_rgba(34,197,94,0.22)] light:bg-[conic-gradient(#84cc16_0_18%,#16a34a_18%_70%,rgba(15,23,42,0.1)_70%)]"><div className="grid h-full w-full place-items-center rounded-full bg-[#09251c] font-display text-xl font-semibold text-white light:bg-navy-800">70%</div></div>
          <div><p className="font-semibold text-white">Estimated bill savings</p><p className="mt-1 text-xs leading-5 text-mist-400">Example result from the solar estimator</p></div>
        </div>
      </div>
    </div>
  );
}

// Loads packages and public settings and renders all home sections.
export default function Home() {
  const packages = useApiData('/packages');
  const settings = useApiData('/settings/public');
  const advance = settings.data?.settings?.advancePaymentPercent ?? 25;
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
      {/* Premium hero: a fully code-native scene, with no large image request. */}
      <section className="sc-home-hero relative isolate min-h-[640px] overflow-hidden border-b border-white/8 bg-navy-900 text-white light:bg-[radial-gradient(circle_at_72%_34%,rgba(34,197,94,0.08),transparent_32%),linear-gradient(135deg,#f8fafc_0%,#f2f7f4_100%)] lg:min-h-[700px] xl:min-h-[760px]">
        <HeroSolarHome />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-navy-900)_0%,color-mix(in_srgb,var(--color-navy-900)_96%,transparent)_30%,color-mix(in_srgb,var(--color-navy-900)_62%,transparent)_49%,transparent_76%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--color-navy-900)_10%,transparent)_0%,transparent_58%,color-mix(in_srgb,var(--color-navy-900)_78%,transparent)_100%)]" />
        <div className="absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-leaf-500/10 blur-3xl" />

        <div className="relative z-10 mx-auto flex min-h-[640px] max-w-[95rem] items-center px-5 py-16 sm:px-8 sm:py-20 lg:min-h-[700px] lg:px-12 xl:min-h-[760px]">
          <div className="sc-hero-copy max-w-2xl pt-4 lg:w-[47%]">
            <p className="flex items-center gap-4 text-sm font-semibold uppercase tracking-[0.34em] text-solar-fg"><span className="h-8 w-1 rounded-full bg-linear-to-b from-leaf-400 to-leaf-600 shadow-[0_0_16px_rgba(34,197,94,0.8)]" />Intelligent Solar Solutions</p>
            <h1 className="mt-6 max-w-[13ch] text-[2.75rem] font-bold leading-[1.04] tracking-[-0.035em] sm:mt-8 sm:text-6xl lg:text-[4rem] xl:text-[4.25rem]">
              Clean power for<br />your home,
              <span className="mt-2 block bg-linear-to-r from-solar-300 via-yellow-300 to-solar-500 bg-clip-text text-transparent light:from-solar-600 light:via-solar-500 light:to-solar-600">cared for end to end.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-mist-300">
              A complete, worry-free solar experience — from personalized planning and professional installation to smart support and long-term care.
            </p>
            <div className="mt-9 flex flex-wrap gap-4">
              <Link to="/estimate" className="btn-primary min-w-52 px-7 py-4 text-base"><Calculator className="h-5 w-5" />Get a free estimate</Link>
              <Link to="/packages" className="btn-ghost min-w-44 border-white/30 bg-black/20 px-7 py-4 text-base text-white light:border-navy-600 light:bg-navy-800 light:text-white">View packages</Link>
            </div>
            <p className="mt-6 flex items-center gap-3 text-sm text-mist-300"><ShieldCheck className="h-5 w-5 text-leaf-fg" />Clear estimates, connected service and safe support in one place.</p>
          </div>
        </div>

        <div className="absolute right-[25%] top-14 z-10 hidden flex-col items-center text-center min-[1440px]:flex">
          <LogoMark className="h-20 w-20 drop-shadow-[0_0_28px_rgba(251,191,36,0.5)]" />
          <Wordmark className="mt-3 text-3xl drop-shadow-lg" />
        </div>
        <HeroStat icon={House} title="Smart planning" text="Built around your home" className="left-[46%] top-[24%]" />
        <HeroStat icon={Zap} title="Savings insight" text="Before you place an order" className="right-[5%] top-[19%]" />
        <HeroStat icon={Headphones} title="AI help, any time" text="Team replies in office hours" className="right-[3%] top-[42%]" />
        <HeroEnergyPanel />
        <div className="absolute bottom-5 right-6 z-20 hidden items-center gap-2 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-xs text-white/65 backdrop-blur light:border-navy-600 light:bg-navy-800/95 light:text-mist-400 lg:flex"><Sparkles className="h-3.5 w-3.5 text-solar-fg" />Illustrative monitoring preview</div>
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
