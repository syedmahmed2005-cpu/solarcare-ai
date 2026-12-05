// Warranty model (warranty module): equipment warranties, activated automatically when a
// technician completes an installation. Periods come from the warrantyYears setting.
import mongoose from 'mongoose';

const warrantySchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    equipment: [
      {
        item: String, // e.g. "Solar panels", "Hybrid inverter"
        model: String,
        serial: String,
        warrantyYears: Number,
        endDate: Date,
      },
    ],
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ['active', 'expired', 'void'], default: 'active' },
    // Reminders n8n already sent (each only once): "expiry:<equipment line id>:30" / ":7" (days
    // before that part's warranty ends) and "maintenance:<n>" (preventive maintenance every 6 months).
    remindersSent: [String],
  },
  { timestamps: true },
);

// Adds whole years to a date.
function addYears(date, years) {
  const d = new Date(date);
  d.setFullYear(d.getFullYear() + years);
  return d;
}

// What was installed, with the warranty part ('panels', 'inverter', 'battery', 'installation')
// for each line. Works for estimator designs (order.system) and fixed packages (populated).
export function orderEquipment(order) {
  const system = order.system || {};
  const pkg = order.package || {};
  if (system.custom) {
    return [
      { item: 'Solar panels', model: `${system.panelCount} × ${system.panelWatts || 585} W (${system.capacityKw} kW)`, part: 'panels' },
      { item: 'Hybrid inverter', model: system.inverterLabel, part: 'inverter' },
      { item: 'Installation workmanship', model: `${system.capacityKw} kW system`, part: 'installation' },
    ];
  }
  const lines = [
    { item: 'Solar panels', model: `${pkg.panels?.count || ''} × ${pkg.panels?.wattage || ''} W ${pkg.panels?.model || ''}`.trim(), part: 'panels' },
    { item: 'Inverter', model: pkg.inverter?.model || '', part: 'inverter' },
  ];
  if (pkg.battery?.capacityKwh) lines.push({ item: 'Battery', model: pkg.battery.model, part: 'battery' });
  lines.push({ item: 'Installation workmanship', model: pkg.name || `${system.capacityKw} kW system`, part: 'installation' });
  return lines;
}

// Activates the warranty for a completed order (once per order) from the installation date.
// `years` is the warrantyYears setting, e.g. { panels: 10, inverter: 5, battery: 5, installation: 1 }.
warrantySchema.statics.activateForOrder = async function activateForOrder(order, startDate, years) {
  const existing = await this.findOne({ order: order._id });
  if (existing) return existing;
  const equipment = orderEquipment(order).map(({ item, model, part }) => ({
    item,
    model,
    warrantyYears: Number(years[part]) || 1,
    endDate: addYears(startDate, Number(years[part]) || 1),
  }));
  const endDate = new Date(Math.max(...equipment.map((e) => e.endDate.getTime())));
  return this.create({ order: order._id, customer: order.customer._id || order.customer, equipment, startDate, endDate, status: 'active' });
};

export default mongoose.model('Warranty', warrantySchema);
