// Admin interface inventory (/admin/inventory): stock table with reserved/available and
// low-stock badges, add/edit/delete items, stock adjustments and stock history.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, Pencil, ArrowUpDown, History, Search, Trash2, Boxes, Building2, Power } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDateTime, formatPKR } from '../../lib/format.js';
import Modal from '../../components/Modal.jsx';
import FormField, { SelectField } from '../../components/FormField.jsx';
import { Alert, PageHeader, LoadingState, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';

const CATEGORIES = ['panel', 'inverter', 'battery', 'structure', 'cable', 'protection', 'accessory', 'other'];
// Stock that is not reserved (can be negative when short).
const available = (i) => (i.quantity || 0) - (i.reserved || 0);
// True when available stock is at or below the alert level.
const isLow = (i) => available(i) <= i.lowStockThreshold;

// Dialog to add a new item or edit / delete an existing one.
function ItemForm({ item, suppliers, onSaved, onClose }) {
  const editing = Boolean(item);
  const [form, setForm] = useState({
    name: item?.name || '',
    sku: item?.sku || '',
    category: item?.category || 'panel',
    unit: item?.unit || 'pcs',
    quantity: '',
    lowStockThreshold: item?.lowStockThreshold ?? 5,
    reorderQuantity: item?.reorderQuantity ?? 10,
    supplier: item?.supplier?._id || '',
    unitCost: item?.unitCost ?? '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const onChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: undefined }));
  };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const { quantity, ...rest } = form;
      const body = editing ? rest : { ...rest, quantity: quantity || 0 };
      await api(editing ? `/admin/inventory/${item._id}` : '/admin/inventory', { method: editing ? 'PATCH' : 'POST', body });
      onSaved(editing ? `${form.name} updated.` : `${form.name} added.`);
    } catch (err) {
      setErrors(err.fieldErrors);
      setMessage(err.message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await api(`/admin/inventory/${item._id}`, { method: 'DELETE' });
      onSaved(`${item.name} deleted.`);
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? `Edit ${item.name}` : 'Add inventory item'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && <Alert type="error">{message}</Alert>}
        <FormField label="Name" name="name" value={form.name} onChange={onChange} error={errors.name} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="SKU" name="sku" value={form.sku} onChange={onChange} error={errors.sku} placeholder="e.g. INV-HY-6K" />
          <SelectField label="Category" name="category" value={form.category} onChange={onChange} error={errors.category}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </SelectField>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {!editing && <FormField label="Opening stock" name="quantity" type="number" min="0" value={form.quantity} onChange={onChange} error={errors.quantity} />}
          <FormField label="Unit" name="unit" value={form.unit} onChange={onChange} error={errors.unit} />
          <FormField label="Low-stock alert at" name="lowStockThreshold" type="number" min="0" value={form.lowStockThreshold} onChange={onChange} error={errors.lowStockThreshold} />
          <FormField label="Quantity to reorder" name="reorderQuantity" type="number" min="1" value={form.reorderQuantity} onChange={onChange} error={errors.reorderQuantity} hint="Included in the supplier WhatsApp alert." />
          <FormField label="Unit cost (PKR)" name="unitCost" type="number" min="0" value={form.unitCost} onChange={onChange} error={errors.unitCost} />
        </div>
        <SelectField label="Supplier company" name="supplier" value={form.supplier} onChange={onChange} error={errors.supplier} hint="Low-stock WhatsApps are sent to this supplier's registered number.">
          <option value="">No supplier assigned</option>
          {(suppliers || []).filter((supplier) => supplier.isActive || supplier._id === form.supplier).map((supplier) => (
            <option key={supplier._id} value={supplier._id}>{supplier.name}{supplier.isActive ? '' : ' (inactive)'}</option>
          ))}
        </SelectField>
        {editing && <p className="text-xs text-mist-500">Change stock levels with “Adjust stock” so every change is logged.</p>}
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {editing ? (
            <button type="button" className="btn-ghost text-danger-fg" onClick={remove} disabled={busy}>
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          ) : <span />}
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add item'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SupplierManager({ suppliers, onSaved, onClose }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    setErrors((current) => ({ ...current, [event.target.name]: undefined }));
  };

  const edit = (supplier) => {
    setEditing(supplier);
    setForm({ name: supplier.name, phone: supplier.phone ? `0${supplier.phone.slice(2)}` : '', email: supplier.email || '', notes: supplier.notes || '' });
    setErrors({});
    setMessage('');
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await api(editing ? `/admin/inventory-suppliers/${editing._id}` : '/admin/inventory-suppliers', {
        method: editing ? 'PATCH' : 'POST',
        body: form,
      });
      onSaved(editing ? `${form.name} updated.` : `${form.name} added as an inventory supplier.`);
    } catch (error) {
      setErrors(error.fieldErrors || {});
      setMessage(error.message);
      setBusy(false);
    }
  }

  async function toggle(supplier) {
    const active = !supplier.isActive;
    if (!active && !window.confirm(`Deactivate ${supplier.name}? Assigned items will stop sending supplier alerts until the company is restored or replaced.`)) return;
    setBusy(true);
    try {
      await api(`/admin/inventory-suppliers/${supplier._id}`, { method: 'PATCH', body: { isActive: active } });
      onSaved(`${supplier.name} ${active ? 'restored' : 'deactivated'}.`);
    } catch (error) {
      setMessage(error.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Inventory suppliers" onClose={onClose} wide>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <h3 className="font-semibold text-white">{editing ? `Edit ${editing.name}` : 'Add supplier company'}</h3>
          {message && <Alert type="error">{message}</Alert>}
          <FormField label="Company name" name="name" value={form.name} onChange={change} error={errors.name} />
          <FormField label="WhatsApp number" name="phone" type="tel" placeholder="0300 1234567" value={form.phone} onChange={change} error={errors.phone} hint="Automatic reorder alerts are sent here." />
          <FormField label="Email (optional)" name="email" type="email" value={form.email} onChange={change} error={errors.email} />
          <div>
            <label htmlFor="supplier-notes" className="field-label">Notes (optional)</label>
            <textarea id="supplier-notes" name="notes" rows={3} className="input" value={form.notes} onChange={change} maxLength={500} />
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save supplier' : 'Add supplier'}</button>
            {editing && <button type="button" className="btn-ghost" onClick={() => { setEditing(null); setForm({ name: '', phone: '', email: '', notes: '' }); }}>Cancel edit</button>}
          </div>
        </form>

        <div>
          <h3 className="mb-3 font-semibold text-white">Registered companies</h3>
          {(suppliers || []).length === 0 && <p className="text-sm text-mist-400">No supplier companies registered yet.</p>}
          <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
            {(suppliers || []).map((supplier) => (
              <div key={supplier._id} className={`rounded-xl border border-white/8 p-3 ${supplier.isActive ? '' : 'opacity-55'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">{supplier.name}</p>
                    <p className="text-sm text-mist-400">+{supplier.phone}{supplier.email ? ` · ${supplier.email}` : ''}</p>
                    {supplier.notes && <p className="mt-1 text-xs text-mist-500">{supplier.notes}</p>}
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className="btn-ghost px-2.5 py-1.5" onClick={() => edit(supplier)} title="Edit supplier"><Pencil className="h-4 w-4" /></button>
                    <button type="button" className="btn-ghost px-2.5 py-1.5" onClick={() => toggle(supplier)} title={supplier.isActive ? 'Deactivate supplier' : 'Restore supplier'}><Power className="h-4 w-4" /></button>
                  </div>
                </div>
                <Badge tone={supplier.isActive ? 'green' : 'red'}>{supplier.isActive ? 'Active' : 'Inactive'}</Badge>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// Dialog to add or remove stock with a reason.
function AdjustForm({ item, onSaved, onClose }) {
  const [direction, setDirection] = useState('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) return setErrors({ change: 'Enter a whole number above 0' });
    setBusy(true);
    setMessage('');
    try {
      await api(`/admin/inventory/${item._id}/adjust`, { method: 'POST', body: { change: direction === 'add' ? n : -n, reason } });
      onSaved(`Stock for ${item.name} ${direction === 'add' ? 'increased' : 'reduced'} by ${n} ${item.unit}.`);
    } catch (err) {
      setErrors(err.fieldErrors);
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={`Adjust stock — ${item.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-mist-300">
          In stock: <strong className="text-white">{item.quantity} {item.unit}</strong> · reserved {item.reserved || 0} · available {available(item)}
        </p>
        {message && <Alert type="error">{message}</Alert>}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Direction">
          {[['add', 'Add stock'], ['remove', 'Remove stock']].map(([v, l]) => (
            <button type="button" key={v} role="radio" aria-checked={direction === v} onClick={() => setDirection(v)} className={`btn ${direction === v ? 'bg-leaf-500/15 text-leaf-fg ring-1 ring-leaf-500/50' : 'btn-ghost'}`}>
              {l}
            </button>
          ))}
        </div>
        <FormField label={`Quantity (${item.unit})`} name="change" type="number" min="1" value={amount} onChange={(e) => { setAmount(e.target.value); setErrors({}); }} error={errors.change} />
        <FormField label="Reason" name="reason" placeholder={direction === 'add' ? 'e.g. New shipment received' : 'e.g. Damaged in storage'} value={reason} onChange={(e) => { setReason(e.target.value); setErrors({}); }} error={errors.reason} />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save adjustment'}</button>
      </form>
    </Modal>
  );
}

// Dialog listing the last stock changes of an item.
function HistoryModal({ item, onClose }) {
  const { data, error, loading } = useApiData(`/admin/inventory/${item._id}/movements`);
  return (
    <Modal title={`Stock history — ${item.name}`} onClose={onClose} wide>
      {loading && <LoadingState />}
      {error && <ErrorState error={error} />}
      {data?.movements.length === 0 && <p className="text-sm text-mist-400">No stock changes recorded yet.</p>}
      <ul className="max-h-[60vh] divide-y divide-white/8 overflow-y-auto">
        {data?.movements.map((m) => (
          <li key={m._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span>
              <Badge tone={m.type === 'reservation' ? 'sky' : m.quantityChange > 0 ? 'green' : 'orange'}>{m.type}</Badge>{' '}
              <span className="text-white">{m.reason}</span>
              <span className="block text-xs text-mist-500">{formatDateTime(m.createdAt)}{m.by?.name ? ` · ${m.by.name}` : ''}</span>
            </span>
            <span className="text-right text-mist-300">
              {m.quantityChange ? `${m.quantityChange > 0 ? '+' : ''}${m.quantityChange} stock` : ''}
              {m.reservedChange ? `${m.reservedChange > 0 ? '+' : ''}${m.reservedChange} reserved` : ''}
              <span className="block text-xs text-mist-500">after: {m.quantityAfter} in stock · {m.reservedAfter} reserved</span>
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// Stock table with search, category filter and low-stock filter.
export default function AdminInventory() {
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useApiData('/admin/inventory');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [dialog, setDialog] = useState(null); // { type, item }
  const [notice, setNotice] = useState('');
  const lowOnly = params.get('low') === '1';

  const items = (data?.items || []).filter(
    (i) =>
      (!lowOnly || isLow(i)) &&
      (!category || i.category === category) &&
      (!search || `${i.name} ${i.sku}`.toLowerCase().includes(search.toLowerCase())),
  );
  const lowCount = (data?.items || []).filter(isLow).length;

  const saved = (msg) => {
    setDialog(null);
    setNotice(msg);
    reload();
  };

  return (
    <div>
      <PageHeader
        label="Inventory"
        title="Stock & suppliers"
        subtitle="Set alert levels and reorder quantities per item. Low stock automatically alerts both the admin and the assigned supplier company."
        actions={<><button type="button" className="btn-ghost" onClick={() => setDialog({ type: 'suppliers' })}><Building2 className="h-4 w-4" /> Add supplier</button><button type="button" className="btn-primary" onClick={() => setDialog({ type: 'item' })}><Plus className="h-4 w-4" /> Add inventory</button></>}
      />
      {notice && <Alert type="success" className="mb-4">{notice}</Alert>}
      {lowCount > 0 && !lowOnly && (
        <Alert type="warning" className="mb-4">
          {lowCount} item{lowCount > 1 ? 's are' : ' is'} at or below the low-stock level.{' '}
          <button className="font-semibold underline" onClick={() => setParams({ low: '1' })}>Show only low stock</button>
        </Alert>
      )}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-500" />
          <input className="input pl-10" placeholder="Search name or SKU…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search inventory" />
        </div>
        <select className="input sm:w-48" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-mist-300">
          <input type="checkbox" className="h-4 w-4 accent-[#10B981]" checked={lowOnly} onChange={(e) => setParams(e.target.checked ? { low: '1' } : {})} />
          Low stock only
        </label>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && items.length === 0 && <EmptyState icon={Boxes} title="No items match" />}
      {items.length > 0 && (
        <div className="sc-mobile-table card overflow-x-auto p-0">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Item</th>
                <th className="px-5 py-3 font-semibold">Category</th>
                <th className="px-5 py-3 font-semibold">Supplier</th>
                <th className="px-5 py-3 text-right font-semibold">In stock</th>
                <th className="px-5 py-3 text-right font-semibold">Reserved</th>
                <th className="px-5 py-3 text-right font-semibold">Available</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {items.map((i) => (
                <tr key={i._id}>
                  <td data-label="Item" className="px-5 py-3">
                    <span className="font-medium text-white">{i.name}</span>
                    <span className="block font-mono text-xs text-mist-500">{i.sku}{i.unitCost ? ` · ${formatPKR(i.unitCost)}/${i.unit}` : ''}</span>
                  </td>
                  <td data-label="Category" className="px-5 py-3 capitalize text-mist-300">{i.category}</td>
                  <td data-label="Supplier" className="px-5 py-3 text-mist-300">
                    {i.supplier?.name || <span className="text-mist-500">Not assigned</span>}
                    {i.supplier && <span className="block text-xs text-mist-500">Order {i.reorderQuantity} {i.unit}</span>}
                  </td>
                  <td data-label="In stock" className="px-5 py-3 text-right text-white">{i.quantity} <span className="text-xs text-mist-500">{i.unit}</span></td>
                  <td data-label="Reserved" className="px-5 py-3 text-right text-mist-300">{i.reserved || 0}</td>
                  <td data-label="Available" className={`px-5 py-3 text-right font-semibold ${available(i) < 0 ? 'text-danger-fg' : 'text-white'}`}>{available(i)}</td>
                  <td data-label="Status" className="px-5 py-3">{isLow(i) ? <Badge tone="red">Low at {i.lowStockThreshold} · reorder {i.reorderQuantity}</Badge> : <Badge tone="green">OK</Badge>}</td>
                  <td data-label="Actions" className="px-5 py-3">
                    <div className="flex justify-end gap-1">
                      <button className="btn-ghost px-2.5 py-1.5" onClick={() => setDialog({ type: 'adjust', item: i })} title="Adjust stock" aria-label={`Adjust stock for ${i.name}`}><ArrowUpDown className="h-4 w-4" /></button>
                      <button className="btn-ghost px-2.5 py-1.5" onClick={() => setDialog({ type: 'item', item: i })} title="Edit" aria-label={`Edit ${i.name}`}><Pencil className="h-4 w-4" /></button>
                      <button className="btn-ghost px-2.5 py-1.5" onClick={() => setDialog({ type: 'history', item: i })} title="History" aria-label={`Stock history for ${i.name}`}><History className="h-4 w-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialog?.type === 'item' && <ItemForm item={dialog.item} suppliers={data?.suppliers || []} onSaved={saved} onClose={() => setDialog(null)} />}
      {dialog?.type === 'suppliers' && <SupplierManager suppliers={data?.suppliers || []} onSaved={saved} onClose={() => setDialog(null)} />}
      {dialog?.type === 'adjust' && <AdjustForm item={dialog.item} onSaved={saved} onClose={() => setDialog(null)} />}
      {dialog?.type === 'history' && <HistoryModal item={dialog.item} onClose={() => setDialog(null)} />}
    </div>
  );
}
