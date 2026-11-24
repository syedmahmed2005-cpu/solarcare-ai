import { LogoMark, Wordmark } from '../../components/Logo.jsx';

// Two-column frame for the login and register pages.
export default function AuthShell({ label, title, subtitle, children, footer }) {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2">
      <div className="hidden flex-col items-start lg:flex">
        <LogoMark className="h-20 w-20" />
        <Wordmark className="mt-6 text-5xl" />
        <span className="mt-4 h-0.5 w-20 rounded-full bg-linear-to-r from-leaf-500 to-leaf-600" />
        <p className="label-caps mt-6">Intelligent Solar Solutions</p>
        <p className="mt-3 max-w-sm text-mist-400">for a Sustainable Tomorrow — track your orders, payments, installation and warranty in one place.</p>
      </div>
      <div className="card mx-auto w-full max-w-md p-8">
        <p className="label-caps">{label}</p>
        <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-mist-400">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-6 border-t border-white/5 pt-5 text-center text-sm text-mist-400">{footer}</div>}
      </div>
    </section>
  );
}
