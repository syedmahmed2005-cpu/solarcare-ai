// Public legal pages: Privacy Policy (/privacy) and Terms of Service (/terms). Short, plain
// text; the contact email and WhatsApp number come from the public settings.
import { Link } from 'react-router';
import { useApiData } from '../../lib/api.js';
import { formatPhone } from '../../lib/format.js';

const LAST_UPDATED = '9 December 2026';

// One titled block of a legal page.
function Section({ title, children }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold text-white">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-mist-300">{children}</div>
    </section>
  );
}

// A bullet list inside a section.
function Bullets({ items }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

// How to reach SolarCare: the contact email and the support WhatsApp number from the settings.
function ContactLine() {
  const { data } = useApiData('/settings/public');
  const email = data?.settings?.contactEmail;
  const whatsapp = data?.settings?.supportWhatsapp;
  if (!email && !whatsapp) return <p>Contact us through the Contact section on the home page.</p>;
  return (
    <p>
      {email && (
        <>
          Email{' '}
          <a href={`mailto:${email}`} className="font-semibold text-leaf-fg hover:underline">
            {email}
          </a>
        </>
      )}
      {email && whatsapp && ' or message us on WhatsApp at '}
      {!email && whatsapp && 'Message us on WhatsApp at '}
      {whatsapp && (
        <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="font-semibold text-leaf-fg hover:underline">
          {formatPhone(whatsapp)}
        </a>
      )}
      .
    </p>
  );
}

// Frame shared by both pages: label, title, last-updated date and the text card.
function LegalPage({ label, title, intro, children }) {
  return (
    <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <p className="label-caps">{label}</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">{title}</h1>
      <p className="mt-5 text-xs text-mist-500">Last updated: {LAST_UPDATED}</p>
      <div className="card mt-8">
        <p className="text-sm leading-relaxed text-mist-300">{intro}</p>
        {children}
      </div>
    </section>
  );
}

// /privacy — what SolarCare collects, why, who sees it and how to have it deleted.
export function Privacy() {
  return (
    <LegalPage
      label="Privacy"
      title="Privacy Policy"
      intro="SolarCare AI is a solar installation and service website. This page explains what personal data we collect, why we use it and how you can ask us to delete it."
    >
      <Section title="What we collect">
        <Bullets
          items={[
            'Account details: your name, email address, phone number and address.',
            'Google sign-in: if you choose "Sign in with Google", we receive your Google profile name, email address and profile photo. We never receive your Google password.',
            'Estimates and orders: the details you enter in the estimator, your saved quotes, orders and installation address.',
            'Payments: the amount you paid, the transaction reference and the payment proof screenshot you upload. We do not collect card numbers.',
            'Support: your tickets, photos, reviews and the messages you send to our assistant or support team.',
            'WhatsApp: your WhatsApp number and the messages you exchange with our WhatsApp number.',
          ]}
        />
      </Section>

      <Section title="Why we use it">
        <Bullets
          items={[
            'To prepare your estimate, place your order and verify your advance payment.',
            'To schedule your installation or service visit. The assigned technician sees your name, phone number and address.',
            'To send you receipts, warranty documents and service updates by email and WhatsApp.',
            'To answer your questions. Messages to the AI assistant are processed by Google Gemini to write the reply.',
            'To keep service records and improve our service.',
          ]}
        />
      </Section>

      <Section title="Who we share it with">
        <p>
          We do not sell your personal data. We share it only with the providers that run this service for us (hosting, database, file storage, email delivery, Google
          sign-in and the AI assistant) and with the SolarCare technician assigned to your job.
        </p>
      </Section>

      <Section title="WhatsApp messages">
        <p>We send WhatsApp messages only about your orders, visits and support requests. Reply STOP at any time to stop them and START to receive them again.</p>
      </Section>

      <Section title="Browser storage">
        <p>The website keeps your login and your light or dark theme choice in your browser. We do not use advertising cookies.</p>
      </Section>

      <Section title="Changing or deleting your data">
        <p>
          You can correct your name, phone number and address on your Profile page. To ask for a copy of your data or to have your account and data deleted, contact us
          from the email address or phone number of your account. We keep only the order, payment and warranty records we still need.
        </p>
        <ContactLine />
      </Section>

      <Section title="Changes">
        <p>
          If this policy changes, the new version is published on this page with a new date. See also our{' '}
          <Link to="/terms" className="font-semibold text-leaf-fg hover:underline">
            Terms of Service
          </Link>
          .
        </p>
      </Section>
    </LegalPage>
  );
}

// /terms — basic rules for using the website, estimates, orders and support.
export function Terms() {
  const { data } = useApiData('/settings/public');
  const advance = data?.settings?.advancePaymentPercent;
  return (
    <LegalPage label="Terms" title="Terms of Service" intro="By using the SolarCare AI website, portal or WhatsApp service you agree to these terms.">
      <Section title="Estimates are preliminary">
        <p>
          The estimator, package prices and savings figures are approximate. They are calculated from the details you enter and standard assumptions, and they are not a
          final offer. The final system design and price are confirmed only after a site inspection.
        </p>
      </Section>

      <Section title="Your account">
        <Bullets
          items={[
            'Give correct details so we can contact you and reach your address.',
            'Keep your password private. You are responsible for what is done from your account.',
          ]}
        />
      </Section>

      <Section title="Orders and advance payment">
        <Bullets
          items={[
            `An order is confirmed after we verify your advance payment${advance ? ` (currently ${advance}% of the order total)` : ''}.`,
            'Upload only genuine payment proof. A payment we cannot verify is rejected, and you can submit it again.',
            'Installation and visit dates depend on technician availability, stock, weather and access to the site, and may be moved with notice.',
          ]}
        />
      </Section>

      <Section title="Warranty">
        <p>Warranty periods start when the installation is completed and are listed on the warranty certificate in your account.</p>
      </Section>

      <Section title="Support and safety">
        <p>
          The AI assistant gives general guidance and does not replace a technician. If you notice sparks, a burning smell, smoke or exposed wires, switch the system off if
          it is safe to do so, do not open or touch the equipment, and contact us for a technician visit.
        </p>
      </Section>

      <Section title="Messages">
        <p>We contact you by email and WhatsApp about your orders, visits and support requests. Reply STOP on WhatsApp to stop WhatsApp messages.</p>
      </Section>

      <Section title="Privacy">
        <p>
          How we handle your data is explained in our{' '}
          <Link to="/privacy" className="font-semibold text-leaf-fg hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </Section>

      <Section title="Changes and contact">
        <p>If these terms change, the new version is published on this page with a new date. Questions about these terms:</p>
        <ContactLine />
      </Section>
    </LegalPage>
  );
}
