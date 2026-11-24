// Estimator result card (public estimate page and customer quotes): recommended size, price,
// key numbers, warnings, the calculation steps and the "Preliminary" label.
import { Sun, Zap, Gauge, Ruler } from 'lucide-react';
import { Alert, PreliminaryLabel } from './ui.jsx';
import { formatPKR } from '../lib/format.js';

// One small number tile inside the result card.
function Metric({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border border-white/8 bg-navy-950/40 p-4">
      <div className="flex items-center gap-2 text-xs text-mist-400">
        <Icon className="h-4 w-4 text-solar-fg" /> {label}
      </div>
      <p className="mt-1.5 font-display text-lg font-semibold text-white">{value}</p>
    </div>
  );
}

// Estimator result card with assumptions and the "preliminary" label.
// Works for a fresh estimate (result.package is an object) and a saved quote (populated).
export default function EstimateResult({ result, actions }) {
  const pkg = result.package;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="label-caps">Recommended system</p>
        <PreliminaryLabel />
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="font-display text-5xl font-bold text-white">
            {result.recommendedKw}
            <span className="ml-1 text-2xl text-mist-400">kW</span>
          </p>
          <p className="mt-1 text-mist-300">{pkg?.name}</p>
        </div>
        <div className="text-right">
          <p className="text-sm text-mist-400">Approximate price</p>
          <p className="font-display text-3xl font-bold text-gradient-solar">{formatPKR(result.estimatedPrice)}</p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric icon={Sun} label="Daily usage" value={`${result.dailyUnits} units`} />
        <Metric icon={Zap} label="Size needed" value={`${result.requiredKw} kW`} />
        <Metric icon={Gauge} label="Covers your usage" value={`${result.coveragePercent}%`} />
        <Metric icon={Ruler} label="Roof space needed" value={`${result.roofAreaNeededSqft} sq ft`} />
      </div>

      {pkg && (
        <p className="mt-5 text-sm text-mist-300">
          Includes {pkg.panels?.count} × {pkg.panels?.wattage} W panels, {pkg.inverter?.model}
          {pkg.battery?.capacityKwh ? ` and ${pkg.battery.model}` : ''}. Produces about {result.estimatedMonthlyGeneration} units per month.
        </p>
      )}

      {result.warnings?.length > 0 && (
        <div className="mt-5 space-y-2">
          {result.warnings.map((w) => (
            <Alert key={w} type="warning">{w}</Alert>
          ))}
        </div>
      )}

      <details className="group mt-6 rounded-xl border border-white/8 bg-navy-950/30 p-4" open>
        <summary className="cursor-pointer list-none text-sm font-semibold text-white">
          How we calculated this <span className="text-mist-500 group-open:hidden">(show)</span>
        </summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-mist-300">
          {result.assumptions?.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
      </details>

      {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
