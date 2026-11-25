// Customer interface printable receipt (/customer/receipts/:receiptNo/print): a payment receipt
// (RC-: advance received) or an installation receipt (IR-: equipment, installation date, payment
// record and warranty periods).
import { useParams } from 'react-router';
import { useApiData } from '../../lib/api.js';
import { formatDate, formatPhone, formatPKR } from '../../lib/format.js';
import { ErrorState, LoadingState } from '../../components/ui.jsx';
import PrintSheet from '../../components/PrintSheet.jsx';

// One line of the receipt table.
function Line({ label, children, strong }) {
  return (
    <tr>
      <td className="py-2 pr-4 text-mist-400">{label}</td>
      <td className={`py-2 text-right ${strong ? 'font-display text-lg font-bold text-white' : 'text-mist-100'}`}>{children}</td>
    </tr>
  );
}

// Loads the receipt and renders it on a printable sheet.
export default function PrintReceipt() {
  const { receiptNo } = useParams();
  const { data, error, loading, reload } = useApiData(`/customer/receipts/${receiptNo}`);
  const r = data?.receipt;
  const isPayment = r?.type === 'payment';
  const address = r ? [r.address?.line1, r.address?.area, r.address?.city].filter(Boolean).join(', ') : '';

  return (
    <PrintSheet title={isPayment ? 'Payment receipt' : 'Installation receipt'} number={r?.receiptNo || receiptNo} backTo="/customer/receipts" backLabel="Back to receipts">
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {r && (
        <>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="label-caps text-[0.65rem]">Billed to</p>
              <p className="mt-1 font-semibold text-white">{r.customer?.name}</p>
              <p className="text-sm text-mist-300">{address}</p>
              <p className="text-sm text-mist-300">{formatPhone(r.customer?.phone)} · {r.customer?.email}</p>
            </div>
            <div className="sm:text-right">
              <p className="label-caps text-[0.65rem]">{isPayment ? 'Payment verified on' : 'Installed on'}</p>
              <p className="mt-1 font-semibold text-white">{formatDate(r.date)}</p>
              <p className="text-sm text-mist-300">Order {r.orderId}</p>
              <p className="text-sm text-mist-300">{r.system}{r.capacityKw ? ` (${r.capacityKw} kW)` : ''}</p>
              {r.technician && <p className="text-sm text-mist-300">Installed by {r.technician}</p>}
            </div>
          </div>

          {!isPayment && r.equipment?.length > 0 && (
            <table className="mt-8 w-full text-left text-sm">
              <thead className="border-b border-white/15 text-xs uppercase tracking-wider text-mist-500">
                <tr>
                  <th className="py-2 pr-3">Equipment installed</th>
                  <th className="py-2 pr-3">Warranty</th>
                  <th className="py-2 text-right">Valid until</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {r.equipment.map((e) => (
                  <tr key={e.item}>
                    <td className="py-2.5 pr-3">
                      <span className="font-medium text-white">{e.item}</span>
                      <span className="block text-xs text-mist-400">{e.model}</span>
                    </td>
                    <td className="py-2.5 pr-3">{e.warrantyYears} year{e.warrantyYears === 1 ? '' : 's'}</td>
                    <td className="py-2.5 text-right">{formatDate(e.endDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <table className="mt-8 ml-auto w-full max-w-sm text-sm">
            <tbody className="divide-y divide-white/10">
              <Line label="System price">{formatPKR(r.totalAmount)}</Line>
              <Line label={`Advance paid (${r.advancePercent}%)`}>{formatPKR(r.payment.amount)}</Line>
              {r.payment.reference && <Line label="Transaction reference">{r.payment.reference}</Line>}
              {r.payment.verifiedAt && <Line label="Advance verified">{formatDate(r.payment.verifiedAt)}{!isPayment && r.payment.receiptNo ? ` (${r.payment.receiptNo})` : ''}</Line>}
              <Line label={isPayment ? 'Amount received' : 'Balance due'} strong>
                {formatPKR(isPayment ? r.payment.amount : r.balanceDue)}
              </Line>
              {isPayment && <Line label="Balance due after installation">{formatPKR(r.balanceDue)}</Line>}
            </tbody>
          </table>

          <p className="mt-8 text-xs text-mist-500">
            {isPayment
              ? 'This receipt confirms the advance payment for your order. Keep it for your records.'
              : 'This receipt confirms the installation of your solar system. Your warranty is active from the installation date.'}
          </p>
        </>
      )}
    </PrintSheet>
  );
}
