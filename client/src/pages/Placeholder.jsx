// Placeholder page for sidebar items that are not built yet (customer, technician and
// admin interfaces). Shows what the page will do and on which build day.
import { Construction } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

// Placeholder for pages that are not built yet. Shows what the page will contain.
export default function Placeholder({ item, isHome = false }) {
  const { user } = useAuth();
  const Icon = item.icon;

  return (
    <div className="space-y-6">
      {isHome && (
        <div>
          <p className="label-caps">Welcome back</p>
          <h1 className="mt-2 text-3xl font-semibold">Assalam-o-Alaikum, {user?.name}</h1>
        </div>
      )}
      <div className="card">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg">
            <Icon className="h-6 w-6" />
          </div>
          <div>
            <h2 className="accent-underline text-xl font-semibold">{item.label}</h2>
            <p className="mt-4 max-w-2xl text-mist-300">{item.summary}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-dashed border-solar-500/30 bg-solar-500/5 px-4 py-3 text-sm text-solar-fg-soft">
          <Construction className="h-4 w-4" />
          This page is under construction — planned for day {item.day} of the build.
        </div>
      </div>
    </div>
  );
}
