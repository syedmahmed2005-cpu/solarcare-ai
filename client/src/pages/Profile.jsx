// Shared customer, technician and admin profile page: compact account details,
// real WhatsApp preferences, password changes and technician qualifications.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  BellRing, CalendarClock, CheckCircle2, ChevronDown, KeyRound, Mail,
  MapPin, MessageCircle, Phone, Save, ShieldCheck, Star, UserRound,
} from 'lucide-react';
import FormField from '../components/FormField.jsx';
import { Alert, Badge, ErrorState, InfoRow, LoadingState, PageHeader } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api, useApiData } from '../lib/api.js';

const EMPTY_PROFILE = {
  name: '',
  phone: '',
  address: { line1: '', area: '', city: 'Lahore' },
  whatsappOptOut: false,
};
const EMPTY_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' };
const ROLE_META = {
  customer: { label: 'Customer', title: 'Your profile', tone: 'green', accent: 'from-leaf-500 to-leaf-600' },
  technician: { label: 'Technician', title: 'Your profile', tone: 'sky', accent: 'from-sky-400 to-sky-600' },
  admin: { label: 'Administrator', title: 'Your profile', tone: 'orange', accent: 'from-solar-400 to-solar-600' },
};

function profileForm(user) {
  return {
    name: user?.name || '',
    phone: user?.phone || '',
    address: {
      line1: user?.address?.line1 || '',
      area: user?.address?.area || '',
      city: user?.address?.city || 'Lahore',
    },
    whatsappOptOut: Boolean(user?.whatsappOptOut),
  };
}

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'SC';
}

function PreferenceSwitch({ checked, disabled, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="WhatsApp reminders and updates"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-400/70 disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-leaf-500' : 'bg-mist-600'}`}
    >
      <span className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const { data, error, loading, reload } = useApiData('/auth/me');
  const [form, setForm] = useState(EMPTY_PROFILE);
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);
  const [profileErrors, setProfileErrors] = useState({});
  const [passwordErrors, setPasswordErrors] = useState({});
  const [profileMessage, setProfileMessage] = useState(null);
  const [passwordMessage, setPasswordMessage] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (data?.user) setForm(profileForm(data.user));
  }, [data]);

  const setAddress = (field, value) => setForm((current) => ({ ...current, address: { ...current.address, [field]: value } }));

  async function saveProfile(event) {
    event.preventDefault();
    setSavingProfile(true);
    setProfileErrors({});
    setProfileMessage(null);
    try {
      await api('/auth/profile', { method: 'PATCH', body: form });
      const refreshed = await refreshUser();
      setForm(profileForm(refreshed.user));
      setProfileMessage({ type: 'success', text: 'Profile and communication preferences saved.' });
      reload();
    } catch (err) {
      setProfileErrors(err.fieldErrors);
      setProfileMessage({ type: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setPasswordErrors({});
    setPasswordMessage(null);
    if (passwords.newPassword !== passwords.confirmPassword) {
      setPasswordErrors({ confirmPassword: 'Passwords do not match' });
      return;
    }

    setSavingPassword(true);
    try {
      const result = await api('/auth/password', {
        method: 'POST',
        body: { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword },
      });
      setPasswords(EMPTY_PASSWORDS);
      setPasswordMessage({ type: 'success', text: result.message });
    } catch (err) {
      setPasswordErrors(err.fieldErrors);
      setPasswordMessage({ type: 'error', text: err.message });
    } finally {
      setSavingPassword(false);
    }
  }

  const technician = data?.technicianProfile;
  const isTechnician = user?.role === 'technician';
  const role = ROLE_META[user?.role] || ROLE_META.customer;
  const whatsappEnabled = Boolean(form.phone) && !form.whatsappOptOut;
  const memberSince = useMemo(() => {
    if (!data?.user?.createdAt) return 'Not available';
    return new Date(data.user.createdAt).toLocaleDateString('en-PK', { dateStyle: 'medium' });
  }, [data?.user?.createdAt]);

  return (
    <div className="sc-profile-page">
      <PageHeader
        label="Account"
        title={role.title}
        subtitle="Manage your details, communication preferences and account security in one place."
      />
      {loading && !data && <LoadingState label="Loading profile…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <form onSubmit={saveProfile} className="sc-profile-workspace grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(19rem,0.6fr)]" noValidate>
          <section className="card min-w-0 overflow-hidden p-0">
            <div className="sc-profile-identity flex flex-col gap-4 border-b border-white/8 bg-linear-to-r from-white/4 to-transparent p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-linear-to-br ${role.accent} text-lg font-bold text-white shadow-lg`}>
                  {data.user.avatarUrl ? <img src={data.user.avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : initials(form.name)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-lg font-semibold">{form.name || 'SolarCare account'}</h2><Badge tone={role.tone}>{role.label}</Badge></div>
                  <p className="mt-1 truncate text-sm text-mist-400">{data.user.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-leaf-fg"><CheckCircle2 className="h-4 w-4" />Active account</div>
            </div>

            <div className="sc-profile-details p-4 sm:p-5">
              <div className="mb-4 flex items-start gap-3">
                <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-leaf-fg" />
                <div><h2 className="font-semibold">Personal information</h2><p className="text-xs text-mist-400 sm:text-sm">Used for orders, appointments and account communication.</p></div>
              </div>
              {profileMessage && <Alert type={profileMessage.type} className="mb-4">{profileMessage.text}</Alert>}
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Full name" name="name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={profileErrors.name} />
                <FormField label="Phone / WhatsApp" name="phone" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={profileErrors.phone} />
                <div className="sm:col-span-2"><FormField label="Login email" name="email" type="email" value={data.user.email} disabled hint="Contact support if this email needs to change." /></div>
              </div>

              <div className="my-4 flex items-center gap-2 border-t border-white/7 pt-4"><MapPin className="h-4 w-4 text-solar-fg" /><h3 className="text-sm font-semibold">Service address</h3></div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.8fr]">
                <FormField label="Street address" name="address.line1" autoComplete="street-address" value={form.address.line1} onChange={(e) => setAddress('line1', e.target.value)} error={profileErrors['address.line1']} />
                <FormField label="Area" name="address.area" value={form.address.area} onChange={(e) => setAddress('area', e.target.value)} error={profileErrors['address.area']} />
                <FormField label="City" name="address.city" autoComplete="address-level2" value={form.address.city} onChange={(e) => setAddress('city', e.target.value)} error={profileErrors['address.city']} />
              </div>
            </div>
          </section>

          <aside className="sc-profile-sidebar min-w-0 space-y-4">
            <section className="card p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-leaf-fg" />
                <div className="min-w-0 flex-1"><h2 className="font-semibold">Communication</h2><p className="mt-0.5 text-xs leading-5 text-mist-400">Choose how SolarCare keeps you updated.</p></div>
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/3 p-3">
                  <Mail className="h-4 w-4 shrink-0 text-sky-fg" />
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium">Email updates</p><p className="truncate text-xs text-mist-500">{data.user.email}</p></div>
                  <Badge tone="green">On</Badge>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/3 p-3">
                  <MessageCircle className="h-4 w-4 shrink-0 text-leaf-fg" />
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium">WhatsApp reminders & updates</p><p className="truncate text-xs text-mist-500">{form.phone || 'Add a phone number first'}</p></div>
                  <PreferenceSwitch checked={whatsappEnabled} disabled={!form.phone} onChange={(enabled) => setForm({ ...form, whatsappOptOut: !enabled })} />
                </div>
              </div>
              <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-mist-500"><Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" />Important order, appointment, payment and service messages use your saved WhatsApp number.</p>
            </section>

            <section className="sc-account-summary card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Account status</h2><ShieldCheck className="h-5 w-5 text-leaf-fg" /></div>
              <dl className="mt-2 divide-y divide-white/8">
                <InfoRow label="Role"><Badge tone={role.tone}>{role.label}</Badge></InfoRow>
                <InfoRow label="Status"><Badge tone="green">Active</Badge></InfoRow>
                <InfoRow label="Member since">{memberSince}</InfoRow>
              </dl>
            </section>
          </aside>

          {isTechnician && (
            <section className="card p-4 sm:p-5 xl:col-span-2">
              <div className="grid gap-4 lg:grid-cols-[1fr_1fr_auto] lg:items-center">
                <div><h2 className="font-semibold">Qualifications & service</h2><p className="mt-1 text-xs text-mist-400">Managed by the admin for accurate job matching.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><p className="field-label">Skills</p><div className="flex flex-wrap gap-1.5">{technician?.skills?.length ? technician.skills.map((skill) => <Badge key={skill} tone="green">{skill.replace('-', ' ')}</Badge>) : <span className="text-sm text-mist-400">No skills assigned.</span>}</div></div>
                  <div><p className="field-label">Service areas</p><div className="flex flex-wrap gap-1.5">{technician?.serviceAreas?.length ? technician.serviceAreas.map((area) => <Badge key={area} tone="sky">{area}</Badge>) : <span className="text-sm text-mist-400">No areas assigned.</span>}</div></div>
                </div>
                <div className="flex flex-wrap items-center gap-3 lg:justify-end">
                  <span className="inline-flex items-center gap-1 text-sm"><Star className="h-4 w-4 fill-solar-400 text-solar-400" />{Number(technician?.ratingAvg || 0).toFixed(1)} ({technician?.ratingCount || 0})</span>
                  <Link to="/technician/availability" className="btn-ghost"><CalendarClock className="h-4 w-4" />Availability</Link>
                </div>
              </div>
            </section>
          )}

          <div className="sc-profile-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-start sm:justify-between xl:col-span-2">
            <details className="group card w-full overflow-hidden p-0 sm:max-w-2xl">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 sm:px-5">
                <KeyRound className="h-4.5 w-4.5 shrink-0 text-solar-fg" />
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Password & security</p><p className="truncate text-xs text-mist-500">{data.hasPassword ? 'Update your password securely' : 'Your account uses password-free sign-in'}</p></div>
                <ChevronDown className="h-4 w-4 text-mist-400 transition group-open:rotate-180" />
              </summary>
              <div className="border-t border-white/8 p-4 sm:p-5">
                {data.hasPassword ? (
                  <>
                    {passwordMessage && <Alert type={passwordMessage.type} className="mb-4">{passwordMessage.text}</Alert>}
                    <div className="grid gap-3 md:grid-cols-3">
                      <FormField label="Current password" name="currentPassword" type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} error={passwordErrors.currentPassword} />
                      <FormField label="New password" name="newPassword" type="password" autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} error={passwordErrors.newPassword} />
                      <FormField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} error={passwordErrors.confirmPassword} />
                    </div>
                    <button type="button" className="btn-ghost mt-4 w-full sm:w-auto" disabled={savingPassword} onClick={savePassword}><ShieldCheck className="h-4 w-4" />{savingPassword ? 'Changing…' : 'Change password'}</button>
                  </>
                ) : (
                  <Alert type="info">No password is stored for this account. Continue using its existing Google or password-free sign-in method.</Alert>
                )}
              </div>
            </details>
            <button className="btn-primary w-full shrink-0 justify-center sm:w-auto" disabled={savingProfile}><Save className="h-4 w-4" />{savingProfile ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
