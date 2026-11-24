import { Link } from 'react-router';
import {
  ArrowRight, Calculator, ClipboardList, CreditCard, Wrench, ShieldCheck, MessageCircle,
  CalendarClock, BarChart3, Bell,
} from 'lucide-react';
import { LogoMark, Wordmark } from '../../components/Logo.jsx';

const STEPS = [
  { icon: Calculator, title: 'Assess', text: 'Tell us your monthly units and appliances. Get a recommended system size instantly.' },
  { icon: ClipboardList, title: 'Order', text: 'Save your quote and place an order with your address and preferred date.' },
  { icon: CreditCard, title: 'Pay advance', text: 'Submit your transaction reference and screenshot. We verify it quickly.' },
  { icon: Wrench, title: 'Install', text: 'A qualified technician is scheduled. Follow every step on your timeline.' },
  { icon: ShieldCheck, title: 'Care', text: 'Warranty, receipts, service visits and AI support, all in one place.' },
];

const FEATURES = [
  { icon: MessageCircle, title: 'AI support on web & WhatsApp', text: 'Ask about your system, warranty or a fault. Safety issues go straight to a technician.' },
  { icon: CalendarClock, title: 'Smart technician scheduling', text: 'The right technician for your area and job, at the earliest available slot.' },
  { icon: Bell, title: 'Instant updates', text: 'Email and WhatsApp notifications at every step, plus reminders before each visit.' },
  { icon: BarChart3, title: 'Transparent tracking', text: 'Pending → Payment Verified → Scheduled → In Progress → Completed.' },
];

export default function Home() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-28">
          <div>
            <p className="label-caps">Intelligent Solar Solutions</p>
            <h1 className="mt-5 text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
              Clean power for your home,
              <span className="block text-gradient-solar">cared for end to end.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-mist-300">
              From the first estimate to installation and years of service — SolarCare automates every step so you
              always know what&apos;s happening with your solar system.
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
      <section className="border-y border-white/5 bg-navy-950/40">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <p className="label-caps">How it works</p>
          <h2 className="accent-underline mt-3 text-3xl font-semibold">Five steps to solar</h2>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <div key={title} className="card p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-solar-500/10 text-solar-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-display text-2xl font-bold text-white/10">0{i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-mist-400">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <p className="label-caps">Why SolarCare</p>
        <h2 className="accent-underline mt-3 text-3xl font-semibold">Service that keeps working after installation</h2>
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="card flex gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-500">
                <Icon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-mist-400">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Call to action */}
      <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <div className="card flex flex-col items-start justify-between gap-6 bg-linear-to-r from-navy-700/80 to-navy-800/80 p-10 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold">How big a system do you need?</h2>
            <p className="mt-2 text-mist-300">Answer a few questions and get a recommended size and approximate price.</p>
          </div>
          <Link to="/estimate" className="btn-solar px-6 py-3 text-base">
            Start the estimate <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
