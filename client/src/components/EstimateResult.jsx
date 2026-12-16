// Estimator recommendation dashboard used by the public calculator and saved quotes: system
// summary, option comparison, real monthly generation chart and transparent assumptions.
import { useEffect, useRef, useState } from 'react';
import { CircleCheckBig, Coins, Gauge, Grid3X3, Leaf, PanelTop, Ruler, Sun, TrendingUp, Zap } from 'lucide-react';
import { Alert, Badge, PreliminaryLabel } from './ui.jsx';
import { estimateOptions, formatPKR } from '../lib/format.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SUN_FACTORS = [0.7, 0.78, 0.87, 0.98, 1.12, 1.23, 1.26, 1.17, 1.05, 0.94, 0.82, 0.74];

// A code-native visual that keeps the page lightweight and works in both themes.
function SolarArrayVisual() {
  return (
    <svg viewBox="0 0 360 210" className="h-auto w-full max-w-sm drop-shadow-[0_24px_28px_rgba(34,197,94,0.20)]" role="img" aria-label="Solar panel array illustration">
      <defs>
        <linearGradient id="panel-face" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#0f4f74" /><stop offset="1" stopColor="#071b35" /></linearGradient>
        <radialGradient id="panel-glow"><stop stopColor="#4ade80" stopOpacity=".55" /><stop offset="1" stopColor="#22c55e" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="180" cy="106" rx="145" ry="94" fill="url(#panel-glow)" />
      <path d="M74 78 244 42l58 90-171 38z" fill="url(#panel-face)" stroke="#7dd3fc" strokeWidth="3" />
      {[105, 139, 173, 207, 241, 275].map((x) => <path key={x} d={`M${x} 71 ${x + 57} 161`} stroke="#7dd3fc" strokeOpacity=".55" strokeWidth="1.4" />)}
      {[68, 92, 116, 140].map((y, index) => <path key={y} d={`M${85 + index * 15} ${y} ${257 + index * 15} ${y - 36}`} stroke="#7dd3fc" strokeOpacity=".55" strokeWidth="1.4" />)}
      <path d="m133 169-7 24m137-53 14 31M113 193h34m116-22h35" stroke="#7b8fa1" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}

// A top metric in the recommendation dashboard.
function Metric({ icon: Icon, label, value, detail }) {
  return (
    <div className="rounded-2xl border border-leaf-500/20 bg-linear-to-br from-leaf-500/10 to-navy-950/30 p-4">
      <div className="flex flex-wrap items-center gap-2 text-leaf-fg"><Icon className="h-5 w-5 shrink-0" /><span className="text-xs font-semibold uppercase tracking-wider">{label}</span></div>
      <p className="mt-3 font-display text-xl font-bold text-white sm:text-2xl">{value}</p>
      {detail && <p className="mt-1 text-xs text-mist-400">{detail}</p>}
    </div>
  );
}

function Row({ label, children }) {
  return <div className="flex items-baseline justify-between gap-3 py-2 text-sm"><dt className="text-mist-400">{label}</dt><dd className="text-right font-medium text-white">{children}</dd></div>;
}

function packageText(pkg) {
  if (!pkg || typeof pkg !== 'object') return '';
  return `${pkg.panels?.count} × ${pkg.panels?.wattage} W panels, ${pkg.inverter?.model}${pkg.battery?.capacityKwh ? ` and ${pkg.battery.model}` : ''}.`;
}

// One comparison option: design, price and the numbers that help the customer decide.
function OptionCard({ option, selected, actions, ratePerUnit }) {
  const primary = option.key === 'full' || option.key === 'recommended';
  return (
    <div className={`relative flex flex-col overflow-hidden rounded-2xl border p-4 sm:p-5 ${primary ? 'border-leaf-500/45 bg-linear-to-br from-leaf-500/12 via-navy-950/30 to-navy-950/45' : 'border-solar-500/25 bg-linear-to-br from-solar-500/8 to-navy-950/40'}`}>
      <div className={`absolute inset-x-0 top-0 h-0.5 ${primary ? 'bg-linear-to-r from-leaf-400 to-leaf-600' : 'bg-linear-to-r from-solar-400 to-solar-600'}`} />
      <div className="flex flex-wrap items-center justify-between gap-2"><p className={`text-xs font-semibold uppercase tracking-[0.22em] ${primary ? 'text-leaf-fg' : 'text-solar-fg'}`}>{option.title}</p>{selected && <Badge tone="green">Your choice</Badge>}</div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div><p className="font-display text-3xl font-bold text-white sm:text-4xl">{option.capacityKw}<span className="ml-1 text-base font-medium text-mist-400">kW</span></p><p className="mt-1 text-sm text-mist-300">{option.panelCount ? `${option.panelCount} × ${option.panelWatts || 585} W panels` : option.name}</p></div>
        <PanelTop className={`h-9 w-9 shrink-0 ${primary ? 'text-leaf-fg' : 'text-solar-fg'}`} />
      </div>
      {option.inverterLabel && <p className="mt-2 text-xs text-mist-400">Paired with {option.inverterLabel}</p>}
      <div className="mt-4 rounded-xl border border-white/8 bg-navy-950/35 p-3"><p className="font-display text-xl font-bold text-gradient-solar">{formatPKR(option.price)}</p><p className="text-xs text-mist-500">Preliminary installed price</p>{option.breakdown && <p className="mt-1 text-[0.7rem] leading-5 text-mist-500">Panels {formatPKR(option.breakdown.panels)} · inverter {formatPKR(option.breakdown.inverter)} · installation {formatPKR(option.breakdown.installation)}</p>}</div>
      <dl className="mt-3 divide-y divide-white/8">
        {option.advanceAmount != null && <Row label="Advance to confirm">{formatPKR(option.advanceAmount)}</Row>}
        <Row label="Monthly generation">≈ {option.monthlyGeneration} kWh</Row>
        <Row label="Usage coverage">{option.coveragePercent}%</Row>
        {option.monthlySavings != null && <Row label="Monthly savings">{formatPKR(option.monthlySavings)}</Row>}
        {option.paybackYears != null && <Row label="Estimated payback">≈ {option.paybackYears} years</Row>}
      </dl>
      {option.monthlySavings != null && ratePerUnit && <p className="mt-2 text-xs leading-5 text-mist-500">Savings use Rs {ratePerUnit}/unit; actual tariff and net-metering results vary.</p>}
      {option.closestPackage && <p className="mt-3 text-xs text-mist-400">Closest fixed package: {option.closestPackage.name}, {formatPKR(option.closestPackage.price)}</p>}
      {!option.inverterLabel && packageText(option.package) && <p className="mt-3 text-xs text-mist-400">{packageText(option.package)}</p>}
      {actions && <div className="mt-auto flex flex-col gap-2 pt-5">{actions}</div>}
    </div>
  );
}

function generationData(result, option) {
  const usage = Math.round((Number(result.dailyUnits) || 0) * 30);
  const factorAverage = SUN_FACTORS.reduce((sum, value) => sum + value, 0) / SUN_FACTORS.length;
  return MONTHS.map((month, index) => ({ month, generation: Math.round((option.monthlyGeneration * SUN_FACTORS[index]) / factorAverage), usage }));
}

// Indicative monthly generation vs. the customer's reported average usage. On a narrow screen
// it is drawn at its real pixel width with every second month, so its labels stay readable.
function GenerationChart({ result, option }) {
  const data = generationData(result, option);
  const svgRef = useRef(null);
  const [drawnWidth, setDrawnWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setDrawnWidth(Math.round(entry.contentRect.width)));
    observer.observe(svgRef.current);
    return () => observer.disconnect();
  }, []);
  const narrow = drawnWidth > 0 && drawnWidth < 480;
  const width = narrow ? drawnWidth : 720;
  const fontSize = narrow ? 14 : 11;
  const height = 260;
  const frame = { left: 54, right: 16, top: 18, bottom: 38 };
  const plotWidth = width - frame.left - frame.right;
  const plotHeight = height - frame.top - frame.bottom;
  const maxValue = Math.max(100, Math.ceil(Math.max(...data.flatMap((item) => [item.generation, item.usage])) / 100) * 100);
  const point = (value, index) => ({ x: frame.left + (index * plotWidth) / 11, y: frame.top + plotHeight - (value / maxValue) * plotHeight });
  const generation = data.map((item, index) => point(item.generation, index));
  const usage = data.map((item, index) => point(item.usage, index));
  const line = (points) => points.map((p, index) => `${index ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const baseY = frame.top + plotHeight;
  const area = `${line(generation)} L${generation.at(-1).x},${baseY} L${generation[0].x},${baseY} Z`;
  return (
    <div className="rounded-2xl border border-white/8 bg-navy-950/30 p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2"><TrendingUp className="h-5 w-5 text-leaf-fg" /><div><h3 className="text-sm font-semibold">Estimated generation vs. usage</h3><p className="text-xs text-mist-500">Seasonal illustration based on the recommended system&apos;s monthly average.</p></div></div>
      <div className="mb-2 flex flex-wrap justify-end gap-4 text-xs text-mist-400"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-leaf-500" />Solar generation</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-solar-400" />Your usage</span></div>
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Estimated monthly solar generation compared with electricity usage">
        <defs><linearGradient id="estimate-generation" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#22c55e" stopOpacity=".48" /><stop offset="95%" stopColor="#22c55e" stopOpacity=".02" /></linearGradient></defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = frame.top + plotHeight * ratio;
          const value = Math.round(maxValue * (1 - ratio));
          return <g key={ratio}><line x1={frame.left} y1={y} x2={width - frame.right} y2={y} stroke="currentColor" className="text-white/8" /><text x={frame.left - 8} y={y + 4} textAnchor="end" fill="var(--color-mist-500)" fontSize={fontSize}>{value}</text></g>;
        })}
        <path d={area} fill="url(#estimate-generation)" />
        <path d={line(generation)} fill="none" stroke="#22c55e" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line(usage)} fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="7 6" strokeLinejoin="round" />
        {generation.map((p, index) => <circle key={data[index].month} cx={p.x} cy={p.y} r="3.5" fill="#22c55e" stroke="var(--color-navy-950)" strokeWidth="2"><title>{data[index].month}: {data[index].generation} kWh generated; {data[index].usage} kWh used</title></circle>)}
        {data.map((item, index) => (!narrow || index % 2 === 0) && <text key={item.month} x={point(0, index).x} y={height - 12} textAnchor="middle" fill="var(--color-mist-400)" fontSize={fontSize}>{item.month}</text>)}
      </svg>
    </div>
  );
}

// Full recommendation. showChart is used on the public calculator; saved quotes stay compact.
export default function EstimateResult({ result, renderActions, selectedKey, showChart = false }) {
  const options = estimateOptions(result);
  const recommended = options[0];
  const annualGeneration = Math.round((recommended?.monthlyGeneration || 0) * 12);
  return (
    <div className="card relative overflow-hidden border-leaf-500/25 p-4 sm:p-6">
      <div className="pointer-events-none absolute right-0 top-0 h-72 w-72 rounded-full bg-leaf-500/10 blur-3xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-leaf-400 to-leaf-600 text-ink shadow-lg shadow-leaf-500/25"><CircleCheckBig className="h-6 w-6" /></div><div><p className="label-caps text-leaf-fg">SolarCare recommendation</p><h2 className="mt-1 text-2xl font-semibold">A system designed around your usage</h2></div></div>
        <PreliminaryLabel />
      </div>

      <div className="relative mt-5 grid items-center gap-5 overflow-hidden rounded-2xl border border-leaf-500/25 bg-linear-to-br from-leaf-500/14 via-navy-950/35 to-navy-950/60 p-4 sm:grid-cols-[0.9fr_1.1fr] sm:p-6">
        <SolarArrayVisual />
        <div className="border-leaf-500/25 sm:border-l sm:pl-6">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-leaf-fg">Recommended panel capacity</p>
          <p className="mt-2 font-display text-5xl font-bold text-gradient-care sm:text-6xl">{recommended?.capacityKw}<span className="ml-2 text-2xl text-white">kW</span></p>
          <p className="mt-2 text-sm leading-6 text-mist-300">{recommended?.panelCount} high-output panels with {recommended?.inverterLabel || 'a matched inverter'}, sized for about {recommended?.coveragePercent}% of your stated usage.</p>
          <div className="mt-4 flex flex-wrap gap-2"><Badge tone="green">{recommended?.title}</Badge><Badge tone="gray">{formatPKR(recommended?.price)}</Badge></div>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric icon={Zap} label="Generation" value={`≈ ${recommended?.monthlyGeneration} kWh`} detail="estimated per month" />
        <Metric icon={Coins} label="Savings" value={`≈ ${formatPKR(recommended?.monthlySavings)}`} detail="estimated per month" />
        <Metric icon={Grid3X3} label="Solar panels" value={recommended?.panelCount || '—'} detail={`${recommended?.panelWatts || 585} W each`} />
        <Metric icon={Gauge} label="Coverage" value={`${recommended?.coveragePercent}%`} detail="of stated usage" />
      </div>

      {showChart && recommended && <div className="relative mt-4"><GenerationChart result={result} option={recommended} /></div>}
      {showChart && <div className="relative mt-4 grid gap-3 sm:grid-cols-3"><Metric icon={Sun} label="Daily usage" value={`${result.dailyUnits} kWh`} detail="reported average" /><Metric icon={Ruler} label="Roof requirement" value={`${result.roofAreaNeededSqft} sq ft`} detail="approximate clear area" /><Metric icon={Leaf} label="Annual output" value={`≈ ${annualGeneration.toLocaleString('en-PK')} kWh`} detail="indicative clean generation" /></div>}

      {(result.notes || (result.budgetNote ? [result.budgetNote] : [])).map((note) => <div key={note} className="relative mt-4"><Alert type="info">{note}</Alert></div>)}
      <div className={`relative mt-5 grid gap-4 ${options.length > 1 ? 'lg:grid-cols-2' : ''}`}>{options.map((option) => <OptionCard key={option.key} option={option} selected={selectedKey === option.key} actions={renderActions?.(option)} ratePerUnit={result.electricityRatePerUnit} />)}</div>
      {result.warnings?.length > 0 && <div className="relative mt-5 space-y-2">{result.warnings.map((warning) => <Alert key={warning} type="warning">{warning}</Alert>)}</div>}
      <details className="group relative mt-5 rounded-xl border border-white/8 bg-navy-950/30 p-4">
        <summary className="cursor-pointer list-none text-sm font-semibold text-white">How SolarCare calculated this <span className="text-mist-500 group-open:hidden">(show details)</span></summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-mist-300">{result.assumptions?.map((assumption) => <li key={assumption}>{assumption}</li>)}</ol>
      </details>
    </div>
  );
}
