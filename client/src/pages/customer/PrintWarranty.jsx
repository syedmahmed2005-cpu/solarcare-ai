// Customer interface printable warranty (/customer/warranty/:id/print): warranty certificate
// with customer, system, installation date, installer and each equipment warranty.
import { useParams } from 'react-router';
import { useApiData } from '../../lib/api.js';
import { daysLeftText, formatDate, formatPhone, systemName } from '../../lib/format.js';
import { ErrorState, LoadingState } from '../../components/ui.jsx';
import PrintSheet from '../../components/PrintSheet.jsx';

// Loads the warranty and renders it on a printable sheet.
export default function PrintWarranty() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApiData(`/customer/warranties/${id}`);
  const w = data?.warranty;
  const address = w ? [w.order?.address?.line1, w.order?.address?.area, w.order?.address?.city].filter(Boolean).join(', ') : '';

  return (
    <PrintSheet title="Warranty certificate" number={w?.order?.orderId} backTo="/customer/warranty" backLabel="Back to warranty">
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {w && (
        <>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="label-caps text-[0.65rem]">Customer</p>
              <p className="mt-1 font-semibold text-white">{w.customer?.name}</p>
              <p className="text-sm text-mist-300">{address}</p>
              <p className="text-sm text-mist-300">{formatPhone(w.customer?.phone)} · {w.customer?.email}</p>
            </div>
            <div className="sm:text-right">
              <p className="label-caps text-[0.65rem]">System</p>
              <p className="mt-1 font-semibold text-white">{systemName(w.order)}</p>
              <p className="text-sm text-mist-300">Installed on {formatDate(w.startDate)}{w.order?.installation?.technician?.name ? ` by ${w.order.installation.technician.name}` : ''}</p>
              <p className="text-sm text-mist-300">Installation receipt {w.order?.installation?.receiptNo || '—'}</p>
            </div>
          </div>

          <table className="mt-8 w-full text-left text-sm">
            <thead className="border-b border-white/15 text-xs uppercase tracking-wider text-mist-500">
              <tr>
                <th className="py-2 pr-3">Equipment</th>
                <th className="py-2 pr-3">Period</th>
                <th className="py-2 pr-3">Valid until</th>
                <th className="py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {w.equipment.map((e) => (
                <tr key={e.item}>
                  <td className="py-2.5 pr-3">
                    <span className="font-medium text-white">{e.item}</span>
                    <span className="block text-xs text-mist-400">{e.model}</span>
                  </td>
                  <td className="py-2.5 pr-3">{e.warrantyYears} year{e.warrantyYears === 1 ? '' : 's'}</td>
                  <td className="py-2.5 pr-3">{formatDate(e.endDate)}</td>
                  <td className="py-2.5 text-right">{e.status === 'active' ? daysLeftText(e.daysLeft) : 'Ended'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-8 rounded-xl bg-navy-950 p-4 text-xs leading-relaxed text-mist-300">
            <p className="font-semibold text-white">Warranty terms (summary)</p>
            <p className="mt-1">
              The warranty covers manufacturing defects of the listed equipment and our installation work for the periods shown, from the installation date. It
              does not cover damage from misuse, unauthorised repairs, natural disasters or electrical surges from the grid. To claim, report the problem in your
              SolarCare account (Support Tickets) with this order number.
            </p>
          </div>
          <p className="mt-6 text-sm">
            Status: <span className="font-semibold text-white">{w.status === 'active' ? `Active — ${daysLeftText(w.daysLeft)}` : w.status === 'void' ? 'Void' : 'Expired'}</span>
            {' · '}Issued {formatDate(w.createdAt)}
          </p>
        </>
      )}
    </PrintSheet>
  );
}
