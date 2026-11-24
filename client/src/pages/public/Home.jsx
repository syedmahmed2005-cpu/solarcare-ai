// Public home page: hero (as on the proposal cover), how it works in 5 steps,
// packages preview, estimate call-to-action, FAQ and contact.
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { LogoMark, Wordmark } from '../../components/Logo.jsx';
import PackageCard from '../../components/PackageCard.jsx';
import { FaqList, ContactCards, HOW_IT_WORKS, faqItems } from './InfoPages.jsx';
import { LoadingState, ErrorState } from '../../components/ui.jsx';
import { useApiData } from '../../lib/api.js';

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

// Loads packages and public settings and renders all home sections.
export default function Home() {
  const packages = useApiData('/packages');
  const settings = useApiData('/settings/public');
  const advance = settings.data?.settings?.advancePaymentPercent ?? 30;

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

      {/* How it works */}
      <section id="how-it-works" className="border-y border-white/5 bg-navy-950/40">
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

      {/* Packages preview */}
      <section id="packages" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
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
      <section id="faq" className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
        <SectionHeading label="FAQ" title="Questions customers ask us" text="Can't find your answer? Ask the SolarCare assistant in the corner of the page." />
        <FaqList items={faqItems(advance)} />
      </section>

      {/* Contact */}
      <section id="contact" className="border-t border-white/5 bg-navy-950/40">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading label="Contact" title="Talk to the SolarCare team" />
          <div className="mt-10">
            <ContactCards whatsapp={settings.data?.settings?.supportWhatsapp} />
          </div>
        </div>
      </section>
    </>
  );
}
