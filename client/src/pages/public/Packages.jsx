// Public packages page: all active packages loaded from the API, with an
// "Order this package" button (guests log in first).
import { Link } from 'react-router';
import { Calculator, ShoppingCart } from 'lucide-react';
import PackageCard from '../../components/PackageCard.jsx';
import { LoadingState, ErrorState, PreliminaryLabel } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApiData } from '../../lib/api.js';

// Loads the packages and shows one card per package.
export default function Packages() {
  const { data, error, loading, reload } = useApiData('/packages');
  const settings = useApiData('/settings/public');
  const { user } = useAuth();
  const advance = settings.data?.settings?.advancePaymentPercent;

  // Customers go straight to the order form; guests log in first and come back to it.
  const orderLink = (pkg) => {
    const target = `/customer/orders/new?package=${pkg._id}`;
    if (user?.role === 'customer') return { to: target };
    return { to: '/login', state: { from: target } };
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="max-w-2xl">
          <p className="label-caps">Our packages</p>
          <h1 className="accent-underline mt-3 text-4xl font-semibold">Solar packages</h1>
          <p className="mt-5 text-mist-300">
            Every package includes Tier-1 panels, inverter, mounting structure, cabling, protection and installation.
            {advance ? ` Confirm your order with a ${advance}% advance.` : ''}
          </p>
          <PreliminaryLabel className="mt-4" />
        </div>
        <Link to="/estimate" className="btn-solar shrink-0">
          <Calculator className="h-4 w-4" /> Not sure? Get an estimate
        </Link>
      </div>

      <div className="mt-12">
        {loading && <LoadingState label="Loading packages…" />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {data && (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {data.packages.map((pkg) => (
              <PackageCard
                key={pkg._id}
                pkg={pkg}
                highlight={pkg.capacityKw === 5}
                actions={
                  user && user.role !== 'customer' ? null : (
                    <Link {...orderLink(pkg)} className="btn-primary w-full">
                      <ShoppingCart className="h-4 w-4" /> Order this package
                    </Link>
                  )
                }
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
