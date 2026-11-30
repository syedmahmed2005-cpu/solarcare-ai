// Customer portal Visit Us page: Johar Town office address, interactive map, directions,
// working hours and contact details using the project's public support settings.
import { Building2, CalendarCheck, Clock3, ExternalLink, MapPin, MessageCircle, Navigation, PhoneCall, ShieldCheck } from 'lucide-react';
import { useApiData } from '../../lib/api.js';
import { formatPhone } from '../../lib/format.js';
import { Alert, PageHeader } from '../../components/ui.jsx';

const OFFICE_NAME = 'SolarCare Customer Office';
const OFFICE_ADDRESS = 'Office 12, First Floor, Block H-3, Main Boulevard, Johar Town, Lahore';
const MAP_QUERY = encodeURIComponent(`${OFFICE_NAME}, ${OFFICE_ADDRESS}`);
const MAP_EMBED_URL = `https://www.google.com/maps?q=${MAP_QUERY}&output=embed`;
const DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${MAP_QUERY}`;

// A compact office-information card.
function DetailCard({ icon: Icon, title, children, note }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-navy-950/30 p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-leaf-500/10 text-leaf-fg"><Icon className="h-5 w-5" /></div>
        <div><h3 className="text-sm font-semibold">{title}</h3><div className="mt-1 text-sm leading-6 text-mist-200">{children}</div>{note && <p className="mt-1 text-xs leading-5 text-mist-500">{note}</p>}</div>
      </div>
    </div>
  );
}

// Shows the customer where the SolarCare project office is and how to plan a visit.
export default function CustomerVisitUs() {
  const settings = useApiData('/settings/public');
  const whatsapp = settings.data?.settings?.supportWhatsapp;

  return (
    <div>
      <PageHeader
        label="Visit SolarCare"
        title="Meet us in Johar Town"
        subtitle="Discuss your quotation, installation plan, documents or service needs with the SolarCare team in person."
        actions={<a href={DIRECTIONS_URL} target="_blank" rel="noreferrer" className="btn-primary"><Navigation className="h-4 w-4" />Get directions</a>}
      />

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.55fr)]">
        <section className="card overflow-hidden p-0">
          <div className="relative min-h-[420px] bg-navy-950 sm:min-h-[520px]">
            <iframe
              title="SolarCare Customer Office map"
              src={MAP_EMBED_URL}
              className="absolute inset-0 h-full w-full border-0 grayscale-[15%] contrast-[1.05]"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-navy-950/45 to-transparent" />
            <div className="pointer-events-none absolute bottom-4 left-4 right-4 sm:bottom-5 sm:left-5 sm:right-auto sm:max-w-md">
              <div className="rounded-2xl border border-white/15 bg-navy-950/90 p-4 shadow-2xl backdrop-blur-md">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-leaf-500 to-leaf-600 text-ink"><MapPin className="h-5 w-5" /></div>
                  <div><p className="font-semibold text-white">{OFFICE_NAME}</p><p className="mt-1 text-sm leading-6 text-mist-300">{OFFICE_ADDRESS}</p></div>
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-3 border-t border-white/8 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <p className="flex items-center gap-2 text-sm text-mist-400"><Building2 className="h-4 w-4 text-leaf-fg" />Near Main Boulevard, Johar Town</p>
            <a href={DIRECTIONS_URL} target="_blank" rel="noreferrer" className="btn-ghost"><ExternalLink className="h-4 w-4" />Open in Google Maps</a>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="card relative overflow-hidden border-leaf-500/25 bg-linear-to-br from-leaf-500/12 via-navy-800/70 to-navy-950/70">
            <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-leaf-500/15 blur-3xl" />
            <div className="relative"><p className="label-caps text-leaf-fg">Customer office</p><h2 className="mt-3 text-2xl font-semibold">Plan your visit</h2><p className="mt-3 text-sm leading-6 text-mist-300">Walk-ins are welcome. For quotations or technical discussions, message us first so the right team member is available.</p></div>
          </div>

          <DetailCard icon={MapPin} title="Office address">{OFFICE_ADDRESS}</DetailCard>
          <DetailCard icon={Clock3} title="Working hours" note="Closed on Sundays and public holidays."><span className="block">Monday – Saturday</span><span className="font-semibold text-white">9:00 am – 6:00 pm</span></DetailCard>
          <DetailCard icon={MessageCircle} title="Confirm before visiting" note="Best for booking a quotation or service discussion.">
            {whatsapp ? <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-leaf-fg hover:underline"><PhoneCall className="h-4 w-4" />{formatPhone(whatsapp)}</a> : <span>Support number will appear here when configured.</span>}
          </DetailCard>
          <DetailCard icon={CalendarCheck} title="What to bring" note="Photos help only when they were taken safely.">Bring your latest electricity bill and any quotation, receipt, warranty card or inverter error details relevant to your visit.</DetailCard>

          <Alert type="info"><span className="inline-flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />For sparks, smoke, fire or electric-shock risk, do not travel with damaged equipment. Keep away and use Support Tickets for urgent help.</span></Alert>
        </aside>
      </div>
    </div>
  );
}
