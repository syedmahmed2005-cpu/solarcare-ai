// Estimator service (quotes module, CLAUDE.md section 7): component-based sizing.
// Needed kW = max(monthly units / 30 / (peak sun hours × efficiency), appliance load).
// A system is a whole number of panels (panelWattage setting); its kW = panels × wattage.
// Each system gets the smallest standard inverter whose rating × maxDcAcRatio (setting, 1.10)
// covers its kW, i.e. panels may exceed the inverter rating by up to 10% (the cheapest pair above that);
// the roof area caps every option. Price = kW × panel rate + inverter price + installation fee.
// Cards: "Full coverage", plus "Best value" (only on a smaller inverter) or "Best within your budget".
import Package from '../models/Package.js';
import Setting from '../models/Setting.js';

export const AC_KW = 1.5; // running power of a 1.5-ton inverter AC
export const FAN_KW = 0.08; // ceiling fan
export const DIVERSITY = 0.6; // share of connected load running at the same time
export const SQFT_PER_KW = 70; // roof area per kW including panel spacing
export const MIN_KW = 1; // smallest system we design
export const MAX_KW = 24; // largest system: two 12 kW inverters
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
export const PANEL_SKU = 'PNL-585-NB'; // the panel item in inventory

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

// Constants and appliance list for the Smart Requirement Form.
export async function getEstimatorConfig() {
  const { peakSunHours, systemEfficiency } = await Setting.getMany(['peakSunHours', 'systemEfficiency']);
  return { peakSunHours, systemEfficiency, acKw: AC_KW, fanKw: FAN_KW, diversity: DIVERSITY, sqftPerKw: SQFT_PER_KW, appliances: APPLIANCES, propertyTypes: PROPERTY_TYPES };
}

// All settings the estimator needs (sun hours, efficiency, panel wattage, rates and prices).
export function loadPricing() {
  return Setting.getMany([
    'peakSunHours',
    'systemEfficiency',
    'electricityRatePerUnit',
    'advancePaymentPercent',
    'panelWattage',
    'maxDcAcRatio',
    'minBestValueSavingPct',
    'panelRatePerKw',
    'inverterPrices',
    'installationFee',
  ]);
}

// kW of one panel, from the panelWattage setting (e.g. 585 W → 0.585 kW).
const panelKwOf = (pricing) => Number(pricing.panelWattage) / 1000;
// kW of a whole number of panels.
const kwOfPanels = (panels, pricing) => round(panels * panelKwOf(pricing));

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

// Largest panel kW an inverter setup may run: its rating × maxDcAcRatio (e.g. 10 kW × 1.10 = 11 kW).
const maxPanelKwFor = (capacityKw, pricing) => capacityKw * Number(pricing.maxDcAcRatio);

// Inverter(s) for a system: the smallest single inverter that may run its panels;
// if no single inverter is big enough, the cheapest pair.
export function chooseInverters(kw, pricing) {
  const setups = inverterSetups(pricing);
  const fits = (s) => maxPanelKwFor(s.capacityKw, pricing) >= kw - 1e-9;
  const single = setups.find((s) => s.sizes.length === 1 && fits(s));
  if (single) return single;
  return setups
    .filter((s) => s.sizes.length === 2 && fits(s))
    .sort((x, y) => x.price - y.price || x.capacityKw - y.capacityKw)[0];
}

// Parts list for one system (used for the stock check and reservation when scheduling).
export function systemComponents(kw, panelCount, inverterSizes) {
  const parts = [
    { sku: PANEL_SKU, quantity: panelCount },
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

// Designs one system of `panelCount` panels: real kW, inverter(s), price breakdown and parts list.
export function designSystem(panelCount, pricing) {
  const kw = kwOfPanels(panelCount, pricing);
  const setup = chooseInverters(kw, pricing);
  const breakdown = {
    panels: Math.round(kw * Number(pricing.panelRatePerKw)),
    inverter: setup.price,
    installation: Number(pricing.installationFee),
  };
  return {
    name: `${kw} kW solar system`,
    capacityKw: kw,
    panelCount,
    panelWatts: Number(pricing.panelWattage),
    inverters: setup.sizes,
    inverterKw: setup.capacityKw,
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
  const panelKw = panelKwOf(pricing);
  const packages = await Package.find({ active: true }).sort({ capacityKw: 1 }).lean();

  const { monthlyUnits, acs = 0, fans = 0, otherAppliances = [], roofAreaSqft, budget } = inputs;
  const assumptions = [];
  const warnings = [];
  const notes = []; // information shown above the cards (roof and budget results)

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

  // 3. Needed size → whole panels
  const neededKw = Math.max(energyKw, loadKw);
  const basis = loadKw > energyKw ? 'appliance load' : 'monthly usage';
  const minPanels = Math.ceil(MIN_KW / panelKw - 1e-9);
  const maxPanels = Math.floor(MAX_KW / panelKw + 1e-9);
  const neededPanels = Math.max(minPanels, Math.ceil(neededKw / panelKw - 1e-9));
  let fullPanels = neededPanels;
  let fullTitle = 'Full coverage';
  assumptions.push(
    `Needed size = ${round(neededKw)} kW (based on ${basis}) → ${neededPanels} panels × ${pricing.panelWattage} W = ${kwOfPanels(neededPanels, pricing)} kW.`,
  );
  if (fullPanels > maxPanels) {
    warnings.push(`Your needs (about ${round(neededKw, 1)} kW) are larger than our ${MAX_KW} kW standard design. We will design a larger system at the site inspection.`);
    fullPanels = maxPanels;
    fullTitle = 'Largest standard system';
  }

  const coverageOf = (panels) => Math.min(100, ((kwOfPanels(panels, pricing) * peakSunHours * systemEfficiency * 30) / monthlyUnits) * 100);

  // 4. Roof limit: every option is capped at the panels that fit on the roof.
  const sqftPerPanel = SQFT_PER_KW * panelKw;
  const roofAreaNeededSqft = Math.round(fullPanels * sqftPerPanel);
  if (roofAreaSqft) {
    const roofPanels = Math.floor(roofAreaSqft / sqftPerPanel + 1e-9);
    const roofKw = kwOfPanels(roofPanels, pricing);
    assumptions.push(`Roof space: about ${SQFT_PER_KW} sq ft per kW (${round(sqftPerPanel, 1)} sq ft per panel) → ${roofAreaSqft} sq ft fits ${roofPanels} panels (${roofKw} kW).`);
    if (roofPanels < fullPanels) {
      const capped = Math.max(minPanels, roofPanels);
      warnings.push(
        `Your roof (${roofAreaSqft} sq ft) fits about ${roofPanels} panels (${roofKw} kW), but full coverage needs ${fullPanels} panels (about ${roofAreaNeededSqft} sq ft). ` +
          `All options are limited to ${kwOfPanels(capped, pricing)} kW, which covers about ${Math.round(coverageOf(capped))}% of your usage. A raised structure may allow more.`,
      );
      fullPanels = capped;
      fullTitle = 'Largest for your roof';
    } else {
      notes.push(`Your roof (${roofAreaSqft} sq ft) fits up to ${roofPanels} panels (${roofKw} kW), enough for full coverage (${fullPanels} panels, about ${roofAreaNeededSqft} sq ft).`);
    }
  }

  // 5. One option card: design, price, generation, coverage, savings and payback.
  const makeOption = (key, title, panels) => {
    const system = designSystem(panels, pricing);
    const generation = system.capacityKw * peakSunHours * systemEfficiency * 30;
    const monthlySavings = Math.round(Math.min(generation, monthlyUnits) * electricityRatePerUnit);
    return {
      key,
      title,
      ...system,
      advanceAmount: Math.round((system.price * advancePaymentPercent) / 100),
      monthlyGeneration: Math.round(generation),
      coveragePercent: Math.round(coverageOf(panels)),
      monthlySavings,
      paybackYears: monthlySavings > 0 ? round(system.price / (monthlySavings * 12), 1) : null,
      closestPackage: closestPackage(packages, system.capacityKw),
    };
  };

  const full = makeOption('full', fullTitle, fullPanels);

  // "Best value": the most panels that fit the next smaller inverter setup, shown only if it
  // really uses a smaller inverter, still covers at least 85% of the units and is at least
  // minBestValueSavingPct (setting, 10%) cheaper than full coverage.
  const bestValue = () => {
    const smallerCapacities = inverterSetups(pricing).map((s) => s.capacityKw).filter((c) => c < full.inverterKw);
    if (!smallerCapacities.length) return null;
    const panels = Math.floor(maxPanelKwFor(Math.max(...smallerCapacities), pricing) / panelKw + 1e-9);
    if (panels < minPanels || panels >= fullPanels || coverageOf(panels) < VALUE_MIN_COVERAGE) return null;
    const option = makeOption('value', 'Best value', panels);
    if (option.inverterKw >= full.inverterKw) return null;
    const savingPct = ((full.price - option.price) / full.price) * 100;
    return savingPct >= Number(pricing.minBestValueSavingPct) ? option : null;
  };

  let second = null;
  let budgetNote = '';
  if (budget) {
    if (full.price <= budget) {
      // The budget covers the full need: only the full coverage card.
      budgetNote = `Your budget of ${pkr(budget)} covers the full need: the ${fullTitle.toLowerCase()} system costs ${pkr(full.price)}.`;
    } else {
      // Highest coverage within the budget (the cheaper one when coverage is equal).
      let bestPanels = null;
      for (let panels = fullPanels - 1; panels >= minPanels; panels -= 1) {
        if (designSystem(panels, pricing).price > budget) continue;
        if (bestPanels === null || coverageOf(panels) >= coverageOf(bestPanels)) bestPanels = panels;
      }
      if (bestPanels !== null) {
        second = makeOption('budget', 'Best within your budget', bestPanels);
        budgetNote = `The ${fullTitle.toLowerCase()} system (${pkr(full.price)}) is above your budget of ${pkr(budget)}. The best system within it is ${second.capacityKw} kW (${bestPanels} panels, ${pkr(second.price)}), covering about ${second.coveragePercent}% of your usage.`;
      } else if (fullPanels > minPanels) {
        second = makeOption('budget', 'Smallest system', minPanels);
        budgetNote = `Your budget of ${pkr(budget)} is below our smallest system (${second.capacityKw} kW, ${pkr(second.price)}), shown below. Ask us about instalment options.`;
      } else {
        budgetNote = `Your budget of ${pkr(budget)} is below the price of this system. Ask us about instalment options.`;
      }
    }
  } else {
    second = bestValue();
  }
  if (budgetNote) notes.push(budgetNote);

  assumptions.push(
    `Price = kW × Rs ${Number(pricing.panelRatePerKw).toLocaleString('en-PK')} per kW (panels, structure, cabling, protection) + inverter + installation (${pkr(pricing.installationFee)}).`,
  );
  const oversizePercent = Math.round((Number(pricing.maxDcAcRatio) - 1) * 100);
  assumptions.push(
    `Each system uses the smallest standard inverter (3, 5, 8, 10 or 12 kW) that can run its panels, or the cheapest pair of inverters for larger systems. ` +
      `Panels may exceed the inverter rating by up to ${oversizePercent}% (DC/AC ratio ${Number(pricing.maxDcAcRatio).toFixed(2)}), normal installer practice since panels rarely produce full rated power.`,
  );
  if (!budget) {
    assumptions.push(
      `Best value = the most panels on the next smaller inverter, shown only if it still covers at least ${VALUE_MIN_COVERAGE}% of your units and costs at least ${pricing.minBestValueSavingPct}% less than full coverage.`,
    );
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
    notes,
    electricityRatePerUnit,
    assumptions,
    warnings,
    preliminary: true,
  };
}
