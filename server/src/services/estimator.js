// Estimator service (quotes module, CLAUDE.md section 7): component-based sizing.
// Needed kW = max(monthly units / 30 / (peak sun hours × efficiency), appliance load).
// Panels are sized in 0.5 kW steps; each system gets the smallest standard inverter >= its size
// (the cheapest pair of inverters above 12 kW); the roof area can cap the size.
// Price = panel kW × panel rate + inverter price + installation fee (all admin settings).
// The result has up to two option cards: "Full coverage" and "Best value" / "Best within your budget".
import Package from '../models/Package.js';
import Setting from '../models/Setting.js';

export const AC_KW = 1.5; // running power of a 1.5-ton inverter AC
export const FAN_KW = 0.08; // ceiling fan
export const DIVERSITY = 0.6; // share of connected load running at the same time
export const SQFT_PER_KW = 70; // roof area per kW including panel spacing
export const STEP_KW = 0.5; // panel size step
export const MIN_KW = 1; // smallest system we design
export const MAX_KW = 24; // largest system: two 12 kW inverters
export const PANEL_WATTS = 585; // one Tier-1 panel (inventory item PNL-585-NB)
export const VALUE_MIN_COVERAGE = 85; // "Best value" must still cover this % of monthly units

// Standard inverter sizes and their inventory items (prices are in the inverterPrices setting).
export const INVERTERS = [
  { kw: 3, sku: 'INV-HY-3K', name: 'Hybrid inverter 3 kW' },
  { kw: 5, sku: 'INV-HY-5K', name: 'Hybrid inverter 5 kW' },
  { kw: 8, sku: 'INV-HY-8K', name: 'Hybrid inverter 8 kW' },
  { kw: 10, sku: 'INV-HY-10K', name: 'Hybrid inverter 10 kW' },
  { kw: 12, sku: 'INV-HY-12K', name: 'Hybrid inverter 12 kW' },
];
export const INVERTER_SIZES = INVERTERS.map((i) => i.kw);
const LARGEST_INVERTER_KW = Math.max(...INVERTER_SIZES);

// Other appliances the form offers as checkboxes, with typical running power.
export const APPLIANCES = [
  { key: 'lights', label: 'LED lights (whole house)', kw: 0.2 },
  { key: 'fridge', label: 'Refrigerator', kw: 0.3 },
  { key: 'deep_freezer', label: 'Deep freezer', kw: 0.4 },
  { key: 'tv', label: 'LED TV', kw: 0.1 },
  { key: 'computer', label: 'Computer / laptop', kw: 0.2 },
  { key: 'washing_machine', label: 'Washing machine', kw: 0.5 },
  { key: 'water_pump', label: 'Water pump (1 HP)', kw: 0.75 },
  { key: 'iron', label: 'Iron', kw: 1.0 },
  { key: 'microwave', label: 'Microwave oven', kw: 1.2 },
  { key: 'electric_geyser', label: 'Electric geyser', kw: 2.0 },
];

export const PROPERTY_TYPES = ['house', 'apartment', 'shop', 'office', 'factory', 'farm', 'other'];

// Rounds to d decimal places.
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
// Money in rupees for messages.
const pkr = (n) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
// Rounds a size up / down to the 0.5 kW step.
const stepUp = (kw) => round(Math.ceil(kw / STEP_KW - 1e-9) * STEP_KW);
const stepDown = (kw) => round(Math.floor(kw / STEP_KW + 1e-9) * STEP_KW);

// Constants and appliance list for the Smart Requirement Form.
export async function getEstimatorConfig() {
  const { peakSunHours, systemEfficiency } = await Setting.getMany(['peakSunHours', 'systemEfficiency']);
  return { peakSunHours, systemEfficiency, acKw: AC_KW, fanKw: FAN_KW, diversity: DIVERSITY, sqftPerKw: SQFT_PER_KW, appliances: APPLIANCES, propertyTypes: PROPERTY_TYPES };
}

// All settings the estimator needs (sun hours, efficiency, rates and prices).
export function loadPricing() {
  return Setting.getMany([
    'peakSunHours',
    'systemEfficiency',
    'electricityRatePerUnit',
    'advancePaymentPercent',
    'panelRatePerKw',
    'inverterPrices',
    'installationFee',
  ]);
}

// Price of one inverter size from the settings.
const inverterPrice = (pricing, kw) => Number(pricing.inverterPrices[kw]);

// Every inverter setup we install: one standard inverter, or two inverters for more than 12 kW.
function inverterSetups(pricing) {
  const singles = INVERTER_SIZES.map((kw) => ({ sizes: [kw], capacityKw: kw, price: inverterPrice(pricing, kw) }));
  const pairs = [];
  INVERTER_SIZES.forEach((a, i) => {
    INVERTER_SIZES.slice(i).forEach((b) => {
      if (a + b > LARGEST_INVERTER_KW) pairs.push({ sizes: [b, a], capacityKw: a + b, price: inverterPrice(pricing, a) + inverterPrice(pricing, b) });
    });
  });
  return [...singles, ...pairs];
}

// Inverter(s) for a system: the smallest single inverter >= kW; above 12 kW the cheapest pair.
export function chooseInverters(kw, pricing) {
  const setups = inverterSetups(pricing);
  const single = setups.find((s) => s.sizes.length === 1 && s.capacityKw >= kw - 1e-9);
  if (single) return single;
  return setups
    .filter((s) => s.sizes.length === 2 && s.capacityKw >= kw - 1e-9)
    .sort((x, y) => x.price - y.price || x.capacityKw - y.capacityKw)[0];
}

// Parts list for one system (used for the stock check and reservation when scheduling).
export function systemComponents(kw, panelCount, inverterSizes) {
  const parts = [
    { sku: 'PNL-585-NB', quantity: panelCount },
    { sku: 'STR-GI-KW', quantity: Math.ceil(kw - 1e-9) }, // mounting structure per kW
    { sku: 'CBL-DC-6', quantity: Math.ceil(kw * 12) }, // about 12 m DC cable per kW
    { sku: 'CBL-AC-10', quantity: Math.ceil(15 + kw) }, // inverter to distribution board
    { sku: 'ACC-MC4', quantity: Math.ceil(panelCount / 1.5) },
    { sku: 'PRT-DCB', quantity: inverterSizes.length }, // one DC breaker box per inverter
    { sku: 'PRT-EARTH', quantity: 1 },
  ];
  for (const size of inverterSizes) {
    const sku = INVERTERS.find((i) => i.kw === size).sku;
    const line = parts.find((p) => p.sku === sku);
    if (line) line.quantity += 1;
    else parts.push({ sku, quantity: 1 });
  }
  return parts;
}

// Designs one system of `kw` panels: panel count, inverter(s), price breakdown and parts list.
export function designSystem(kw, pricing) {
  const setup = chooseInverters(kw, pricing);
  const panelCount = Math.ceil((kw * 1000) / PANEL_WATTS - 1e-9);
  const breakdown = {
    panels: Math.round(kw * Number(pricing.panelRatePerKw)),
    inverter: setup.price,
    installation: Number(pricing.installationFee),
  };
  return {
    name: `${kw} kW solar system`,
    capacityKw: kw,
    panelCount,
    inverters: setup.sizes,
    inverterLabel: `${setup.sizes.map((s) => `${s} kW`).join(' + ')} inverter${setup.sizes.length > 1 ? 's' : ''}`,
    price: breakdown.panels + breakdown.inverter + breakdown.installation,
    breakdown,
    components: systemComponents(kw, panelCount, setup.sizes),
  };
}

// The fixed package closest in size (a tie goes to the larger one); shown as information only.
function closestPackage(packages, kw) {
  if (!packages.length) return null;
  let best = packages[0];
  for (const p of packages) {
    if (Math.abs(p.capacityKw - kw) <= Math.abs(best.capacityKw - kw)) best = p;
  }
  return { _id: best._id, name: best.name, capacityKw: best.capacityKw, price: best.price };
}

// Calculates the option cards for the form inputs (see the file header).
export async function estimate(inputs) {
  const pricing = await loadPricing();
  const { peakSunHours, systemEfficiency, electricityRatePerUnit, advancePaymentPercent } = pricing;
  const packages = await Package.find({ active: true }).sort({ capacityKw: 1 }).lean();

  const { monthlyUnits, acs = 0, fans = 0, otherAppliances = [], roofAreaSqft, budget } = inputs;
  const assumptions = [];
  const warnings = [];

  // 1. Energy-based size
  const dailyUnits = monthlyUnits / 30;
  const energyKw = dailyUnits / (peakSunHours * systemEfficiency);
  assumptions.push(`Daily usage = ${monthlyUnits} units ÷ 30 days = ${round(dailyUnits, 1)} units/day.`);
  assumptions.push(`Peak sun hours in Pakistan ≈ ${peakSunHours} per day and overall system efficiency ${Math.round(systemEfficiency * 100)}%.`);
  assumptions.push(`Energy-based size = ${round(dailyUnits, 1)} ÷ (${peakSunHours} × ${systemEfficiency}) = ${round(energyKw)} kW.`);

  // 2. Appliance load cross-check
  const others = APPLIANCES.filter((a) => otherAppliances.includes(a.key));
  const othersKw = others.reduce((sum, a) => sum + a.kw, 0);
  const connectedLoadKw = acs * AC_KW + fans * FAN_KW + othersKw;
  const loadKw = connectedLoadKw * DIVERSITY;
  if (connectedLoadKw > 0) {
    const parts = [];
    if (acs) parts.push(`${acs} AC${acs > 1 ? 's' : ''} × ${AC_KW} kW`);
    if (fans) parts.push(`${fans} fan${fans > 1 ? 's' : ''} × ${FAN_KW} kW`);
    if (others.length) parts.push(`other appliances ${round(othersKw)} kW`);
    assumptions.push(
      `Appliance load: ${parts.join(' + ')} = ${round(connectedLoadKw)} kW connected; about ${Math.round(DIVERSITY * 100)}% runs at the same time → ${round(loadKw)} kW.`,
    );
  }

  // 3. Needed size, rounded up to the next 0.5 kW of panels
  const neededKw = Math.max(energyKw, loadKw);
  const basis = loadKw > energyKw ? 'appliance load' : 'monthly usage';
  let fullKw = Math.max(MIN_KW, stepUp(neededKw));
  let fullTitle = 'Full coverage';
  assumptions.push(`Needed size = ${round(neededKw)} kW (based on ${basis}), rounded up to ${fullKw} kW of panels (${STEP_KW} kW steps).`);
  if (fullKw > MAX_KW) {
    warnings.push(`Your needs (about ${round(neededKw, 1)} kW) are larger than our ${MAX_KW} kW standard design. We will design a larger system at the site inspection.`);
    fullKw = MAX_KW;
    fullTitle = 'Largest standard system';
  }

  // 4. Roof limit
  const roofAreaNeededSqft = Math.round(fullKw * SQFT_PER_KW);
  if (roofAreaSqft) {
    const roofMaxKw = Math.max(MIN_KW, stepDown(roofAreaSqft / SQFT_PER_KW));
    assumptions.push(`Roof space: about ${SQFT_PER_KW} sq ft per kW → your ${roofAreaSqft} sq ft fits up to ${roofMaxKw} kW.`);
    if (roofMaxKw < fullKw) {
      warnings.push(
        `Your roof (${roofAreaSqft} sq ft) fits about ${roofMaxKw} kW, but ${fullKw} kW needs about ${roofAreaNeededSqft} sq ft. The system is limited to ${roofMaxKw} kW; a raised structure may allow more.`,
      );
      fullKw = roofMaxKw;
      fullTitle = 'Largest for your roof';
    }
  }

  // 5. One option card: design, price, generation, coverage, savings and payback.
  const coverageOf = (kw) => Math.min(100, ((kw * peakSunHours * systemEfficiency * 30) / monthlyUnits) * 100);
  const makeOption = (key, title, kw) => {
    const system = designSystem(kw, pricing);
    const generation = kw * peakSunHours * systemEfficiency * 30;
    const monthlySavings = Math.round(Math.min(generation, monthlyUnits) * electricityRatePerUnit);
    return {
      key,
      title,
      ...system,
      advanceAmount: Math.round((system.price * advancePaymentPercent) / 100),
      monthlyGeneration: Math.round(generation),
      coveragePercent: Math.round(coverageOf(kw)),
      monthlySavings,
      paybackYears: monthlySavings > 0 ? round(system.price / (monthlySavings * 12), 1) : null,
      closestPackage: closestPackage(packages, kw),
    };
  };

  const full = makeOption('full', fullTitle, fullKw);

  // "Best value": the largest size on the next smaller inverter setup if it still covers
  // at least 85% of the units; otherwise one 0.5 kW step below full coverage.
  const bestValue = () => {
    const smallerCapacities = inverterSetups(pricing).map((s) => s.capacityKw).filter((c) => c < fullKw - 1e-9);
    if (smallerCapacities.length) {
      const kw = stepDown(Math.max(...smallerCapacities));
      if (kw >= MIN_KW && coverageOf(kw) >= VALUE_MIN_COVERAGE) return makeOption('value', 'Best value', kw);
    }
    const kw = round(fullKw - STEP_KW);
    return kw >= MIN_KW ? makeOption('value', 'Best value', kw) : null;
  };

  let second = null;
  let budgetNote = '';
  if (budget) {
    if (full.price <= budget) {
      second = bestValue();
      budgetNote = `Your budget of ${pkr(budget)} covers the ${fullTitle.toLowerCase()} system (${pkr(full.price)}).`;
    } else {
      // Highest coverage within the budget (the cheaper one when coverage is equal).
      let bestKw = null;
      for (let kw = round(fullKw - STEP_KW); kw >= MIN_KW - 1e-9; kw = round(kw - STEP_KW)) {
        if (designSystem(kw, pricing).price > budget) continue;
        if (bestKw === null || coverageOf(kw) > coverageOf(bestKw)) bestKw = kw;
        else if (coverageOf(kw) === coverageOf(bestKw)) bestKw = kw; // same coverage, smaller and cheaper
      }
      if (bestKw !== null) {
        second = makeOption('budget', 'Best within your budget', bestKw);
        budgetNote = `The ${fullTitle.toLowerCase()} system (${pkr(full.price)}) is above your budget of ${pkr(budget)}. The best system within it is ${bestKw} kW (${pkr(second.price)}), covering about ${second.coveragePercent}% of your usage.`;
      } else if (fullKw > MIN_KW) {
        second = makeOption('budget', 'Smallest system', MIN_KW);
        budgetNote = `Your budget of ${pkr(budget)} is below our smallest system (${MIN_KW} kW, ${pkr(second.price)}), shown below. Ask us about instalment options.`;
      } else {
        budgetNote = `Your budget of ${pkr(budget)} is below the price of this system. Ask us about instalment options.`;
      }
    }
  } else {
    second = bestValue();
  }

  assumptions.push(
    `Price = panels (Rs ${Number(pricing.panelRatePerKw).toLocaleString('en-PK')} per kW incl. structure, cabling and protection) + inverter + installation (${pkr(pricing.installationFee)}).`,
  );
  assumptions.push('Each system uses the smallest standard inverter (3, 5, 8, 10 or 12 kW) at least as large as the panels; above 12 kW the cheapest pair of inverters.');
  if (second?.key === 'value') {
    assumptions.push(`Best value = the largest size on the next smaller inverter if it still covers at least ${VALUE_MIN_COVERAGE}% of your units, otherwise ${STEP_KW} kW below full coverage.`);
  }
  assumptions.push(`Savings use an electricity rate of Rs ${electricityRatePerUnit} per unit; payback = price ÷ yearly savings.`);
  assumptions.push('Batteries are not included (the hybrid inverter can take one later); fixed packages with a battery cost more.');
  assumptions.push('Roof type, structure height and cable lengths can change the final price.');

  return {
    dailyUnits: round(dailyUnits, 1),
    energyKw: round(energyKw),
    connectedLoadKw: round(connectedLoadKw),
    loadKw: round(loadKw),
    requiredKw: round(neededKw),
    recommendedKw: full.capacityKw,
    estimatedPrice: full.price,
    estimatedMonthlyGeneration: full.monthlyGeneration,
    coveragePercent: full.coveragePercent,
    roofAreaNeededSqft,
    options: [full, second].filter(Boolean),
    budgetNote,
    electricityRatePerUnit,
    assumptions,
    warnings,
    preliminary: true,
  };
}
