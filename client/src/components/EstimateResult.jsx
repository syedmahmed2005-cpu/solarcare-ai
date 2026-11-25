// Estimator result (public estimate page and customer quotes): up to two option cards
// ("Full coverage" and "Best value" / "Best within your budget"), each with panel kW, inverter,
// price breakdown, advance, generation, coverage, savings, payback and the closest fixed package
// (information only), plus warnings, the calculation steps and the "Preliminary" label.
import { Sun, Zap, Ruler } from 'lucide-react';
import { Alert, Badge, PreliminaryLabel } from './ui.jsx';
import { estimateOptions, formatPKR } from '../lib/format.js';

// One small number tile at the top of the result.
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

// One label / value line inside an option card.
function Row({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-mist-400">{label}</dt>
      <dd className="text-right font-medium text-white">{children}</dd>
    </div>
  );
}

// Parts of a package (only for quotes saved before component-based sizing).
function packageText(pkg) {
  if (!pkg || typeof pkg !== 'object') return '';
  return `${pkg.panels?.count} × ${pkg.panels?.wattage} W panels, ${pkg.inverter?.model}${pkg.battery?.capacityKwh ? ` and ${pkg.battery.model}` : ''}.`;
}

// One option card: panels, inverter, price and the numbers that help the customer compare.
// `ratePerUnit` is the electricity rate the savings were estimated with.
function OptionCard({ option, selected, actions, ratePerUnit }) {
  const isFirst = option.key === 'full' || option.key === 'recommended';
  return (
    <div className={`flex flex-col rounded-2xl border p-5 ${selected ? 'border-leaf-500/60 bg-leaf-500/5' : 'border-white/8 bg-navy-950/30'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`label-caps ${isFirst ? 'text-leaf-fg' : 'text-solar-fg'}`}>{option.title}</p>
        {selected && <Badge tone="green">Your choice</Badge>}
      </div>

      <p className="mt-3 font-display text-4xl font-bold text-white">
        {option.capacityKw}
        <span className="ml-1 text-xl text-mist-400">kW panels</span>
      </p>
      {option.inverterLabel ? (
        <p className="text-mist-300">
          {option.panelCount} × {option.panelWatts || 585} W panels · <span className="font-semibold text-white">{option.inverterLabel}</span>
        </p>
      ) : (
        <p className="text-mist-300">{option.name}</p>
      )}
      <p className="mt-3 font-display text-2xl font-bold text-gradient-solar">{formatPKR(option.price)}</p>
      <p className="text-xs text-mist-500">Estimated price</p>
      {option.breakdown && (
        <p className="mt-1 text-xs text-mist-500">
          Panels {formatPKR(option.breakdown.panels)} + inverter {formatPKR(option.breakdown.inverter)} + installation{' '}
          {formatPKR(option.breakdown.installation)}
        </p>
      )}

      <dl className="mt-4 divide-y divide-white/8 border-t border-white/8">
        {option.advanceAmount != null && <Row label="Advance to confirm">{formatPKR(option.advanceAmount)}</Row>}
        <Row label="Monthly generation">≈ {option.monthlyGeneration} units</Row>
        <Row label="Covers your usage">{option.coveragePercent}%</Row>
        {option.monthlySavings != null && <Row label="Monthly savings">{formatPKR(option.monthlySavings)}</Row>}
        {option.paybackYears != null && <Row label="Payback">≈ {option.paybackYears} years</Row>}
      </dl>
      {option.monthlySavings != null && ratePerUnit && (
        <p className="mt-2 text-xs text-mist-500">
          Estimated at Rs {ratePerUnit} per unit saved; actual savings depend on your tariff and net-metering rates.
        </p>
      )}

      {option.closestPackage && (
        <p className="mt-3 text-xs text-mist-400">
          Closest fixed package (for information): {option.closestPackage.name}, {formatPKR(option.closestPackage.price)}
        </p>
      )}
      {!option.inverterLabel && packageText(option.package) && <p className="mt-3 text-xs text-mist-400">{packageText(option.package)}</p>}
      {actions && <div className="mt-auto flex flex-col gap-2 pt-5">{actions}</div>}
    </div>
  );
}

// The whole estimate. `renderActions(option)` adds buttons to each card (save / order);
// `selectedKey` marks the card a saved quote was saved with.
// Works for a fresh estimate (packages are objects) and a saved quote (populated).
export default function EstimateResult({ result, renderActions, selectedKey }) {
  const options = estimateOptions(result);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="label-caps">Your estimate</p>
        <PreliminaryLabel />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric icon={Sun} label="Daily usage" value={`${result.dailyUnits} units`} />
        <Metric icon={Zap} label="Size needed" value={`${result.requiredKw} kW`} />
        <Metric icon={Ruler} label="Roof space needed" value={`${result.roofAreaNeededSqft} sq ft`} />
      </div>

      {(result.notes || (result.budgetNote ? [result.budgetNote] : [])).map((note) => (
        <div key={note} className="mt-5">
          <Alert type="info">{note}</Alert>
        </div>
      ))}

      <div className={`mt-5 grid gap-4 ${options.length > 1 ? 'sm:grid-cols-2' : ''}`}>
        {options.map((option) => (
          <OptionCard
            key={option.key}
            option={option}
            selected={selectedKey === option.key}
            actions={renderActions?.(option)}
            ratePerUnit={result.electricityRatePerUnit}
          />
        ))}
      </div>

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
    </div>
  );
}
