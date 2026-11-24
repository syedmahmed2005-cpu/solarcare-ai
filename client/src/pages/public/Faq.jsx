import FaqList from '../../components/FaqList.jsx';
import { useApiData } from '../../lib/useApiData.js';
import { faqItems } from '../../config/content.js';

export default function Faq() {
  const settings = useApiData('/settings/public');
  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <p className="label-caps">Questions</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">Frequently asked questions</h1>
      <p className="mt-5 text-mist-300">Answers about estimates, payments, warranty, net-metering and support.</p>
      <div className="mt-10">
        <FaqList items={faqItems(settings.data?.settings?.advancePaymentPercent ?? 30)} />
      </div>
    </section>
  );
}
