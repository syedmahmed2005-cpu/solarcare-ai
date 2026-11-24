import { Construction } from 'lucide-react';

// Simple public placeholder page with the section 9 heading style.
export default function InfoPage({ label, title, text, day = 1 }) {
  return (
    <section className="mx-auto max-w-4xl px-4 py-20 sm:px-6">
      <p className="label-caps">{label}</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">{title}</h1>
      <p className="mt-6 text-lg text-mist-300">{text}</p>
      <div className="mt-10 flex items-center gap-2 rounded-xl border border-dashed border-solar-500/30 bg-solar-500/5 px-4 py-3 text-sm text-solar-300">
        <Construction className="h-4 w-4" />
        This page is under construction — planned for day {day} of the build.
      </div>
    </section>
  );
}
