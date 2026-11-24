import { Clock, MapPin, MessageCircle } from 'lucide-react';
import { formatPhone } from '../lib/format.js';

// Contact details; the WhatsApp number comes from the admin settings.
export default function ContactCards({ whatsapp }) {
  const cards = [
    {
      icon: MessageCircle,
      title: 'WhatsApp support',
      body: whatsapp ? (
        <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="font-semibold text-leaf-fg hover:underline">
          {formatPhone(whatsapp)}
        </a>
      ) : (
        'Number coming soon'
      ),
      note: 'Order updates, questions and support.',
    },
    { icon: MapPin, title: 'Service area', body: 'Lahore and surroundings', note: 'Homes, shops, offices and small factories.' },
    { icon: Clock, title: 'Working hours', body: 'Mon – Sat, 9:00 am – 6:00 pm', note: 'The AI assistant answers 24/7.' },
  ];
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {cards.map(({ icon: Icon, title, body, note }) => (
        <div key={title} className="card">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg">
            <Icon className="h-5 w-5" />
          </div>
          <h3 className="mt-4 font-semibold">{title}</h3>
          <p className="mt-1.5 text-mist-100">{body}</p>
          <p className="mt-1 text-sm text-mist-400">{note}</p>
        </div>
      ))}
    </div>
  );
}
