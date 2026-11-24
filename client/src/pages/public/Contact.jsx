import ContactCards from '../../components/ContactCards.jsx';
import { useApiData } from '../../lib/useApiData.js';

export default function Contact() {
  const settings = useApiData('/settings/public');
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <p className="label-caps">Get in touch</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">Contact us</h1>
      <p className="mt-5 max-w-2xl text-mist-300">
        Message us on WhatsApp for questions about packages, your order or your system. For quick answers, use the
        SolarCare assistant at the bottom right of every page.
      </p>
      <div className="mt-10">
        <ContactCards whatsapp={settings.data?.settings?.supportWhatsapp} />
      </div>
    </section>
  );
}
