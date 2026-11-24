// Admin interface inventory (/admin/inventory): stock table with reserved/available and
// low-stock badges, add/edit/delete items, stock adjustments and stock history.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, Pencil, ArrowUpDown, History, Search, Trash2, Boxes } from 'lucide-react';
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
function ItemForm({ item, onSaved, onClose }) {
  const editing = Boolean(item);
  const [form, setForm] = useState({
    name: item?.name || '',
    sku: item?.sku || '',
    category: item?.category || 'panel',
    unit: item?.unit || 'pcs',
    quantity: '',
    lowStockThreshold: item?.lowStockThreshold ?? 5,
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
          <FormField label="Unit cost (PKR)" name="unitCost" type="number" min="0" value={form.unitCost} onChange={onChange} error={errors.unitCost} />
        </div>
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
        title="Stock"
        subtitle="“Available” is stock minus what is reserved for scheduled installations."
        actions={<button className="btn-primary" onClick={() => setDialog({ type: 'item' })}><Plus className="h-4 w-4" /> Add item</button>}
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
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Item</th>
                <th className="px-5 py-3 font-semibold">Category</th>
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
                  <td className="px-5 py-3">
                    <span className="font-medium text-white">{i.name}</span>
                    <span className="block font-mono text-xs text-mist-500">{i.sku}{i.unitCost ? ` · ${formatPKR(i.unitCost)}/${i.unit}` : ''}</span>
                  </td>
                  <td className="px-5 py-3 capitalize text-mist-300">{i.category}</td>
                  <td className="px-5 py-3 text-right text-white">{i.quantity} <span className="text-xs text-mist-500">{i.unit}</span></td>
                  <td className="px-5 py-3 text-right text-mist-300">{i.reserved || 0}</td>
                  <td className={`px-5 py-3 text-right font-semibold ${available(i) < 0 ? 'text-danger-fg' : 'text-white'}`}>{available(i)}</td>
                  <td className="px-5 py-3">{isLow(i) ? <Badge tone="red">Low · alert at {i.lowStockThreshold}</Badge> : <Badge tone="green">OK</Badge>}</td>
                  <td className="px-5 py-3">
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

      {dialog?.type === 'item' && <ItemForm item={dialog.item} onSaved={saved} onClose={() => setDialog(null)} />}
      {dialog?.type === 'adjust' && <AdjustForm item={dialog.item} onSaved={saved} onClose={() => setDialog(null)} />}
      {dialog?.type === 'history' && <HistoryModal item={dialog.item} onClose={() => setDialog(null)} />}
    </div>
  );
}
