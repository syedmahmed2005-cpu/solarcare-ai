import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { HOW_IT_WORKS } from '../../config/content.js';

export default function About() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
      <p className="label-caps">About us</p>
      <h1 className="accent-underline mt-3 text-4xl font-semibold">About SolarCare</h1>
      <div className="mt-6 space-y-4 text-lg text-mist-300">
        <p>
          SolarCare installs and looks after solar systems for homes and businesses in Lahore. We built SolarCare AI so
          that every customer can see exactly where their order stands — from the first estimate to years of service.
        </p>
        <p>
          Quotes, payments, technician visits, warranty and support live in one place, with instant email and WhatsApp
          updates and an AI assistant that knows your system.
        </p>
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {HOW_IT_WORKS.map(({ icon: Icon, title }) => (
          <div key={title} className="card flex items-center gap-3 p-4">
            <Icon className="h-5 w-5 shrink-0 text-solar-fg" />
            <span className="text-sm font-semibold text-white">{title}</span>
          </div>
        ))}
      </div>

      <p className="mt-12 text-sm text-mist-500">
        SolarCare AI is a Web Technologies project at COMSATS University Islamabad, Lahore Campus, by Syed Muhammad Ahmed
        and Sheikh Mehdi Raza.
      </p>
      <Link to="/estimate" className="btn-primary mt-8">
        Get your estimate <ArrowRight className="h-4 w-4" />
      </Link>
    </section>
  );
}
