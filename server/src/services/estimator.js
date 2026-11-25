// Estimator service (quotes module, CLAUDE.md section 7): daily units = monthly / 30;
// kW = daily units / (peak sun hours × efficiency); cross-checked with the appliance load
// and rounded up to the nearest package ("Recommended"). A second "Best within your budget"
// option can be any size in 0.5 kW steps, priced between the two nearest package prices.
import Package from '../models/Package.js';
import Setting from '../models/Setting.js';

export const AC_KW = 1.5; // running power of a 1.5-ton inverter AC
export const FAN_KW = 0.08; // ceiling fan
export const DIVERSITY = 0.6; // share of connected load running at the same time
export const SQFT_PER_KW = 70; // roof area per kW including panel spacing
export const STEP_KW = 0.5; // size step for custom systems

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

// The package fields shown in the estimate result.
const packageSummary = (p) =>
  p && {
    _id: p._id,
    name: p.name,
    systemType: p.systemType,
    capacityKw: p.capacityKw,
    price: p.price,
    panels: p.panels,
    inverter: p.inverter,
    battery: p.battery,
    warrantyYears: p.warrantyYears,
    specs: p.specs,
  };

// Price of any size: linear interpolation between the two nearest package prices
// (e.g. 4 kW is halfway between the 3 kW and 5 kW prices), rounded to Rs 1,000.
// `packages` must be sorted by capacity. Outside the package range the nearest price per kW is used.
export function priceForSize(packages, kw) {
  const exact = packages.find((p) => p.capacityKw === kw);
  if (exact) return exact.price;
  const lower = [...packages].reverse().find((p) => p.capacityKw < kw);
  const upper = packages.find((p) => p.capacityKw > kw);
  let price;
  if (lower && upper) {
    price = lower.price + ((upper.price - lower.price) * (kw - lower.capacityKw)) / (upper.capacityKw - lower.capacityKw);
  } else {
    const nearest = lower || upper;
    price = (nearest.price / nearest.capacityKw) * kw;
  }
  return Math.round(price / 1000) * 1000;
}

// The package closest in size (a tie goes to the larger one); custom systems use its parts list.
export function nearestPackage(packages, kw) {
  let best = packages[0];
  for (const p of packages) {
    if (Math.abs(p.capacityKw - kw) <= Math.abs(best.capacityKw - kw)) best = p;
  }
  return best;
}

// Name shown for a custom size.
export const customSystemName = (kw) => `Custom ${kw} kW system`;

// Calculates the recommended system for the form inputs (see the file header).
export async function estimate(inputs) {
  const { peakSunHours, systemEfficiency, electricityRatePerUnit, advancePaymentPercent } = await Setting.getMany([
    'peakSunHours',
    'systemEfficiency',
    'electricityRatePerUnit',
    'advancePaymentPercent',
  ]);
  const packages = await Package.find({ active: true }).sort({ capacityKw: 1 }).lean();
  if (!packages.length) throw new Error('No active packages are configured');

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

  // 3. Pick the larger requirement and round up to a package
  const requiredKw = Math.max(energyKw, loadKw);
  const basis = loadKw > energyKw ? 'appliance load' : 'monthly usage';
  let pkg = packages.find((p) => p.capacityKw >= requiredKw - 1e-9);
  if (pkg) {
    assumptions.push(`Required size = ${round(requiredKw)} kW (based on ${basis}), rounded up to the ${pkg.capacityKw} kW package.`);
  } else {
    pkg = packages[packages.length - 1];
    assumptions.push(`Required size = ${round(requiredKw)} kW (based on ${basis}), more than our largest ${pkg.capacityKw} kW package.`);
    warnings.push(
      `Your needs (about ${round(requiredKw, 1)} kW) are larger than our biggest standard package. We will design a custom system at the site inspection; the ${pkg.name} is shown as a starting point.`,
    );
  }

  const monthlyGeneration = pkg.capacityKw * peakSunHours * systemEfficiency * 30;
  const coveragePercent = Math.min(100, Math.round((monthlyGeneration / monthlyUnits) * 100));
  const article = /^(8|11|18)/.test(String(pkg.capacityKw)) ? 'An' : 'A';
  assumptions.push(`${article} ${pkg.capacityKw} kW system produces about ${Math.round(monthlyGeneration)} units/month (${coveragePercent}% of your usage).`);
  assumptions.push('Price is the standard package price. Roof type, structure height and cable lengths can change the final price.');

  // 4. Roof area check
  const roofAreaNeededSqft = Math.round(pkg.capacityKw * SQFT_PER_KW);
  if (roofAreaSqft) {
    assumptions.push(`Roof space: about ${SQFT_PER_KW} sq ft per kW → ${roofAreaNeededSqft} sq ft needed.`);
    if (roofAreaSqft < roofAreaNeededSqft) {
      warnings.push(`Your roof area (${roofAreaSqft} sq ft) may be too small for ${pkg.capacityKw} kW, which needs about ${roofAreaNeededSqft} sq ft. A raised structure or smaller system may be needed.`);
    }
  }

  // 5. Options: generation, coverage, savings and payback for one size and price.
  const makeOption = ({ key, title, kw, pkg: base, custom }) => {
    const price = custom ? priceForSize(packages, kw) : base.price;
    const generation = kw * peakSunHours * systemEfficiency * 30;
    const monthlySavings = Math.round(Math.min(generation, monthlyUnits) * electricityRatePerUnit);
    return {
      key,
      title,
      custom,
      name: custom ? customSystemName(kw) : base.name,
      capacityKw: kw,
      price,
      advanceAmount: Math.round((price * advancePaymentPercent) / 100),
      monthlyGeneration: Math.round(generation),
      coveragePercent: Math.min(100, Math.round((generation / monthlyUnits) * 100)),
      monthlySavings,
      paybackYears: monthlySavings > 0 ? round(price / (monthlySavings * 12), 1) : null,
      package: packageSummary(base), // the package itself, or the nearest one whose parts a custom size uses
    };
  };
  // A size as an option: the package of that exact size, otherwise a custom system.
  const sizeOption = (kw, key, title) => {
    const exact = packages.find((p) => p.capacityKw === kw);
    return exact ? makeOption({ key, title, kw, pkg: exact, custom: false }) : makeOption({ key, title, kw, pkg: nearestPackage(packages, kw), custom: true });
  };

  const recommended = makeOption({ key: 'recommended', title: 'Recommended', kw: pkg.capacityKw, pkg, custom: false });

  // Smaller sizes in 0.5 kW steps, from the smallest package up to (not including) the recommended size.
  const smallest = packages[0];
  const smallerSizes = [];
  for (let kw = smallest.capacityKw; kw < pkg.capacityKw - 1e-9; kw = round(kw + STEP_KW)) smallerSizes.push(kw);

  let budgetOption = null;
  let budgetNote = '';
  if (budget) {
    if (budget >= recommended.price) {
      budgetNote = `Your budget of ${pkr(budget)} covers the recommended system.`;
    } else {
      const fitKw = [...smallerSizes].reverse().find((kw) => priceForSize(packages, kw) <= budget);
      if (fitKw !== undefined) {
        budgetOption = sizeOption(fitKw, 'budget', 'Best within your budget');
        budgetNote = `The recommended system is above your budget of ${pkr(budget)}. The largest system within it is ${fitKw} kW (${pkr(budgetOption.price)}), covering about ${budgetOption.coveragePercent}% of your usage.`;
      } else if (smallest !== pkg) {
        budgetOption = makeOption({ key: 'budget', title: 'Smallest system', kw: smallest.capacityKw, pkg: smallest, custom: false });
        budgetNote = `Your budget of ${pkr(budget)} is below our smallest system, the ${smallest.name} (${pkr(smallest.price)}), shown below. Ask us about instalment options.`;
      } else {
        budgetNote = `Your budget of ${pkr(budget)} is below the price of the recommended system, which is already our smallest. Ask us about instalment options.`;
      }
    }
  } else if (smallerSizes.length) {
    const kw = smallerSizes[smallerSizes.length - 1];
    budgetOption = sizeOption(kw, 'budget', 'Lower-cost option');
    budgetNote = `No budget entered, so a lower-cost option one step (${STEP_KW} kW) below the recommended size is shown too. Add your budget to see the best system within it.`;
  }

  if (budgetOption?.custom) {
    assumptions.push(`Custom sizes are priced between the two nearest package prices; parts are based on the nearest package (${budgetOption.package.name}).`);
  }
  assumptions.push(`Savings use an electricity rate of Rs ${electricityRatePerUnit} per unit; payback = price ÷ yearly savings.`);

  return {
    dailyUnits: round(dailyUnits, 1),
    energyKw: round(energyKw),
    connectedLoadKw: round(connectedLoadKw),
    loadKw: round(loadKw),
    requiredKw: round(requiredKw),
    recommendedKw: pkg.capacityKw,
    package: packageSummary(pkg),
    estimatedPrice: pkg.price,
    estimatedMonthlyGeneration: Math.round(monthlyGeneration),
    coveragePercent,
    roofAreaNeededSqft,
    options: [recommended, budgetOption].filter(Boolean),
    budgetNote,
    electricityRatePerUnit,
    assumptions,
    warnings,
    preliminary: true,
  };
}
