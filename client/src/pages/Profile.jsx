// Shared customer, technician and admin profile page: responsive contact/address editing,
// password changes, and a read-only technician qualification summary.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CalendarClock, KeyRound, MapPin, Save, ShieldCheck, Star, UserRound } from 'lucide-react';
import FormField from '../components/FormField.jsx';
import { Alert, Badge, ErrorState, InfoRow, LoadingState, PageHeader } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api, useApiData } from '../lib/api.js';

const EMPTY_PROFILE = { name: '', phone: '', address: { line1: '', area: '', city: 'Lahore' } };
const EMPTY_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' };
const ROLE_META = {
  customer: { label: 'Customer', title: 'Your customer profile', tone: 'green' },
  technician: { label: 'Technician', title: 'Your technician profile', tone: 'sky' },
  admin: { label: 'Admin', title: 'Your admin profile', tone: 'orange' },
};

// Converts a stored profile into controlled form fields.
function profileForm(user) {
  return {
    name: user?.name || '',
    phone: user?.phone || '',
    address: {
      line1: user?.address?.line1 || '',
      area: user?.address?.area || '',
      city: user?.address?.city || 'Lahore',
    },
  };
}

// Lets any signed-in role maintain its own account details.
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

  // Saves profile fields and refreshes the account shown throughout the dashboard.
  async function saveProfile(event) {
    event.preventDefault();
    setSavingProfile(true);
    setProfileErrors({});
    setProfileMessage(null);
    try {
      await api('/auth/profile', { method: 'PATCH', body: form });
      const refreshed = await refreshUser();
      setForm(profileForm(refreshed.user));
      setProfileMessage({ type: 'success', text: 'Profile details saved successfully.' });
      reload();
    } catch (err) {
      setProfileErrors(err.fieldErrors);
      setProfileMessage({ type: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  }

  // Verifies both new-password entries before asking the server to change it.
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

  return (
    <div className="sc-profile-page">
      <PageHeader
        label="Profile"
        title={role.title}
        subtitle="Keep your contact details current and protect your account with a strong password."
      />
      {loading && !data && <LoadingState label="Loading profile…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <div className="sc-profile-grid grid min-w-0 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
          <div className="sc-profile-forms min-w-0 space-y-4 sm:space-y-6">
            <form onSubmit={saveProfile} className="card space-y-5 p-4 sm:p-6" noValidate>
              <div className="flex items-start gap-3 sm:items-center">
                <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-leaf-fg sm:mt-0" />
                <div className="min-w-0"><h2 className="font-semibold">Personal information</h2><p className="text-sm text-mist-400">Used for orders, visits and account communication.</p></div>
              </div>
              {profileMessage && <Alert type={profileMessage.type}>{profileMessage.text}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Full name" name="name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={profileErrors.name} />
                <FormField label="Phone number" name="phone" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={profileErrors.phone} hint="Pakistani mobile number, for example 0300 1234567." />
              </div>
              <FormField label="Email address" name="email" type="email" value={data.user.email} disabled hint="Email is your login ID and can only be changed by support." />
              <div className="flex items-center gap-2 pt-1"><MapPin className="h-4 w-4 text-solar-fg" /><h3 className="text-sm font-semibold">Address</h3></div>
              <FormField label="Street address" name="address.line1" autoComplete="street-address" value={form.address.line1} onChange={(e) => setAddress('line1', e.target.value)} error={profileErrors['address.line1']} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Area" name="address.area" value={form.address.area} onChange={(e) => setAddress('area', e.target.value)} error={profileErrors['address.area']} />
                <FormField label="City" name="address.city" autoComplete="address-level2" value={form.address.city} onChange={(e) => setAddress('city', e.target.value)} error={profileErrors['address.city']} />
              </div>
              <button className="btn-primary w-full sm:w-auto" disabled={savingProfile}><Save className="h-4 w-4" />{savingProfile ? 'Saving…' : 'Save profile'}</button>
            </form>

            <form onSubmit={savePassword} className="card space-y-5 p-4 sm:p-6" noValidate>
              <div className="flex items-start gap-3 sm:items-center">
                <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-solar-fg sm:mt-0" />
                <div className="min-w-0"><h2 className="font-semibold">Change password</h2><p className="text-sm text-mist-400">Your current password is required for security.</p></div>
              </div>
              {passwordMessage && <Alert type={passwordMessage.type}>{passwordMessage.text}</Alert>}
              <FormField label="Current password" name="currentPassword" type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} error={passwordErrors.currentPassword} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="New password" name="newPassword" type="password" autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} error={passwordErrors.newPassword} hint="At least 8 characters with a letter and a number." />
                <FormField label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} error={passwordErrors.confirmPassword} />
              </div>
              <button className="btn-ghost w-full sm:w-auto" disabled={savingPassword}><ShieldCheck className="h-4 w-4" />{savingPassword ? 'Changing…' : 'Change password'}</button>
            </form>
          </div>

          <aside className="sc-profile-aside min-w-0 space-y-4 sm:space-y-6">
            <div className="sc-account-summary card p-4 sm:p-6">
              <h2 className="font-semibold">Account</h2>
              <dl className="mt-3 divide-y divide-white/8">
                <InfoRow label="Role"><Badge tone={role.tone}>{role.label}</Badge></InfoRow>
                <InfoRow label="Status"><Badge tone="green">Active</Badge></InfoRow>
                <InfoRow label="Member since">{new Date(data.user.createdAt).toLocaleDateString('en-PK', { dateStyle: 'medium' })}</InfoRow>
              </dl>
            </div>

            {isTechnician && (
              <div className="card space-y-5 p-4 sm:p-6">
                <div><h2 className="font-semibold">Qualifications & service</h2><p className="mt-1 text-sm text-mist-400">Managed by the admin to keep job matching accurate.</p></div>
                <div>
                  <p className="field-label">Skills</p>
                  <div className="flex flex-wrap gap-2">{technician?.skills?.length ? technician.skills.map((skill) => <Badge key={skill} tone="green">{skill.replace('-', ' ')}</Badge>) : <span className="text-sm text-mist-400">No skills assigned.</span>}</div>
                </div>
                <div>
                  <p className="field-label">Service areas</p>
                  <div className="flex flex-wrap gap-2">{technician?.serviceAreas?.length ? technician.serviceAreas.map((area) => <Badge key={area} tone="sky">{area}</Badge>) : <span className="text-sm text-mist-400">No areas assigned.</span>}</div>
                </div>
                <dl className="divide-y divide-white/8">
                  <InfoRow label="Customer rating"><span className="inline-flex items-center gap-1"><Star className="h-4 w-4 fill-solar-400 text-solar-400" />{Number(technician?.ratingAvg || 0).toFixed(1)} ({technician?.ratingCount || 0})</span></InfoRow>
                  <InfoRow label="Working hours">{technician?.availability ? `${technician.availability.startHour}:00–${technician.availability.endHour}:00` : 'Not set'}</InfoRow>
                </dl>
                <Link to="/technician/availability" className="btn-ghost w-full justify-center"><CalendarClock className="h-4 w-4" />Manage availability</Link>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
