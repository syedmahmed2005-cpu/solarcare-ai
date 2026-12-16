// Card showing one solar package (public site): size, price, panels, inverter, battery,
// warranty and features.
import { Link } from 'react-router';
import { Battery, Check, Cpu, PanelsTopLeft, ShieldCheck } from 'lucide-react';
import { formatPKR } from '../lib/format.js';

const TYPE_LABEL = { 'on-grid': 'On-grid', hybrid: 'Hybrid', 'off-grid': 'Off-grid' };

// One solar package. `compact` hides the spec list (used on the home page).
export default function PackageCard({ pkg, compact = false, highlight = false, actions }) {
  return (
    <div className={`sc-package-card card flex h-full flex-col ${highlight ? 'ring-2 ring-leaf-500/60' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label-caps text-[0.65rem]">{TYPE_LABEL[pkg.systemType] || pkg.systemType}</p>
          <h3 className="mt-1.5 text-xl font-semibold">{pkg.name}</h3>
        </div>
        <span className="rounded-xl bg-linear-to-br from-solar-400 to-solar-500 px-3 py-1.5 text-center font-display text-lg font-bold leading-none text-ink"><span className="block text-[0.58rem] font-semibold uppercase tracking-wider opacity-70">System</span><span className="mt-1 block">{pkg.capacityKw} kW</span></span>
      </div>

      {/* Price and generation share a row, or stack when the card itself is narrow. */}
      <div className="@container mt-4 rounded-xl border border-white/8 bg-navy-950/30 p-3">
      <div className="grid gap-3 @min-[13rem]:grid-cols-2">
        <div><p className="text-[0.65rem] font-semibold uppercase tracking-wider text-mist-500">Package price</p><p className="mt-1 font-display text-xl font-bold text-white">{formatPKR(pkg.price)}</p></div>
        <div className="border-white/8 @max-[13rem]:border-t @max-[13rem]:pt-3 @min-[13rem]:border-l @min-[13rem]:pl-3"><p className="text-[0.65rem] font-semibold uppercase tracking-wider text-mist-500">Est. generation</p><p className="mt-1 font-display text-lg font-semibold text-white">{pkg.estimatedMonthlyUnits ? `≈ ${pkg.estimatedMonthlyUnits}` : '—'}</p><p className="text-[0.68rem] text-mist-500">units / month</p></div>
      </div>
      </div>
      {pkg.description && <p className="mt-3 text-sm text-mist-300">{pkg.description}</p>}

      <ul className="mt-5 space-y-2 text-sm text-mist-300">
        <li className="flex gap-2">
          <PanelsTopLeft className="mt-0.5 h-4 w-4 shrink-0 text-solar-fg" />
          {pkg.panels?.count} × {pkg.panels?.wattage} W panels
        </li>
        <li className="flex gap-2">
          <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-solar-fg" />
          {pkg.inverter?.model}
        </li>
        <li className="flex gap-2">
          <Battery className="mt-0.5 h-4 w-4 shrink-0 text-solar-fg" />
          {pkg.battery?.capacityKwh ? pkg.battery.model : 'No battery (grid-tied)'}
        </li>
        <li className="flex gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-solar-fg" />
          Coverage: panels {pkg.warrantyYears?.panels} yr · inverter {pkg.warrantyYears?.inverter} yr · installation {pkg.warrantyYears?.installation} yr
        </li>
      </ul>

      {!compact && pkg.specs?.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-white/8 pt-4 text-sm text-mist-300">
          {pkg.specs.map((s) => (
            <li key={s} className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-fg" /> {s}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-6">
        {actions ?? (
          <Link to="/packages" className="btn-ghost w-full">
            View details
          </Link>
        )}
      </div>
    </div>
  );
}
