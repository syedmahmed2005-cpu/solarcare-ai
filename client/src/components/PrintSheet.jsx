// Printable document frame (customer warranty and receipts): a light "paper" page with the
// SolarCare letterhead in both themes, and a toolbar (back + print) that is hidden when printing.
import { Link } from 'react-router';
import { Printer } from 'lucide-react';
import Logo from './Logo.jsx';

// Wraps a document; `backTo` is where the "Back" link goes.
export default function PrintSheet({ title, number, backTo, backLabel, children }) {
  return (
    <div className="paper min-h-screen bg-navy-950 px-4 py-8 text-mist-100 print:bg-navy-800 print:p-0">
      <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
        <Link to={backTo} className="sc-tap text-sm font-medium text-mist-400 hover:text-white">← {backLabel}</Link>
        <button className="btn-primary" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print or save as PDF
        </button>
      </div>
      <article className="mx-auto max-w-3xl rounded-2xl bg-navy-800 p-5 shadow-lg ring-1 ring-white/10 sm:p-10 print:max-w-none print:rounded-none print:shadow-none print:ring-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6">
          <Logo tagline />
          <div className="text-right">
            <p className="label-caps">{title}</p>
            {number && <p className="mt-1 font-display text-xl font-bold text-white">{number}</p>}
          </div>
        </header>
        <div className="pt-6">{children}</div>
        <footer className="mt-10 border-t border-white/10 pt-4 text-center text-xs text-mist-500">
          SolarCare · Intelligent Solar Solutions for a Sustainable Tomorrow · Lahore, Pakistan
        </footer>
      </article>
    </div>
  );
}
