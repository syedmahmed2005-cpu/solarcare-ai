// All page routes of the React app: public pages, and the customer, technician and admin
// interfaces (each protected by role). Sidebar pages without a built page show a placeholder.
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import PublicLayout from './layouts/PublicLayout.jsx';
import DashboardLayout from './layouts/DashboardLayout.jsx';
import ProtectedRoute, { GuestOnly } from './components/ProtectedRoute.jsx';
import Home from './pages/public/Home.jsx';
import Packages from './pages/public/Packages.jsx';
import Estimate from './pages/public/Estimate.jsx';
import NotFound from './pages/public/NotFound.jsx';
import { Privacy, Terms } from './pages/public/Legal.jsx';
import { Login, Register } from './pages/auth/AuthPages.jsx';
import Placeholder from './pages/Placeholder.jsx';
import CustomerOverview from './pages/customer/Overview.jsx';
import QuotePage from './pages/customer/QuotePage.jsx';
import NewOrder from './pages/customer/NewOrder.jsx';
import Orders from './pages/customer/Orders.jsx';
import OrderDetail from './pages/customer/OrderDetail.jsx';
import Payment from './pages/customer/Payment.jsx';
import Payments from './pages/customer/Payments.jsx';
import Wallet from './pages/customer/Wallet.jsx';
import CustomerTickets from './pages/customer/Tickets.jsx';
import NewTicket from './pages/customer/NewTicket.jsx';
import CustomerTicketDetail from './pages/customer/TicketDetail.jsx';
import CustomerWarranty from './pages/customer/Warranty.jsx';
import PrintWarranty from './pages/customer/PrintWarranty.jsx';
import CustomerReceipts from './pages/customer/Receipts.jsx';
import PrintReceipt from './pages/customer/PrintReceipt.jsx';
import CustomerServiceHistory from './pages/customer/ServiceHistory.jsx';
import CustomerReviews from './pages/customer/Reviews.jsx';
import CustomerAssistant from './pages/customer/Assistant.jsx';
import CustomerVisitUs from './pages/customer/VisitUs.jsx';
import AdminOrders from './pages/admin/Orders.jsx';
import AdminOrderDetail from './pages/admin/OrderDetail.jsx';
import AdminPayments from './pages/admin/Payments.jsx';
import AdminScheduling from './pages/admin/Scheduling.jsx';
import AdminInventory from './pages/admin/Inventory.jsx';
import AdminTechnicians from './pages/admin/Technicians.jsx';
import AdminCustomers from './pages/admin/Customers.jsx';
import AdminCustomerDetail from './pages/admin/CustomerDetail.jsx';
import AdminQuotations from './pages/admin/Quotations.jsx';
import AdminSettings from './pages/admin/Settings.jsx';
import AdminWhatsAppOutbox from './pages/admin/WhatsAppOutbox.jsx';
import AdminWhatsAppSimulator from './pages/admin/WhatsAppSimulator.jsx';
import AdminTickets from './pages/admin/Tickets.jsx';
import AdminTicketDetail from './pages/admin/TicketDetail.jsx';
import AdminReviews from './pages/admin/Reviews.jsx';
import AdminWarranties from './pages/admin/Warranties.jsx';
import AdminKnowledgeBase from './pages/admin/KnowledgeBase.jsx';
import TechnicianDashboard from './pages/technician/Dashboard.jsx';
import TechnicianSchedule from './pages/technician/Schedule.jsx';
import TechnicianJobs from './pages/technician/Jobs.jsx';
import TechnicianJobDetail from './pages/technician/JobDetail.jsx';
import TechnicianAvailability from './pages/technician/Availability.jsx';
import TechnicianRatings from './pages/technician/Ratings.jsx';
import Profile from './pages/Profile.jsx';
import { AREAS } from './config/navigation.js';
import { adminPortalUrl, hasDedicatedAdminPortal, isAdminPortal } from './lib/portal.js';
import { Spinner } from './components/ui.jsx';

// Recharts is only needed on the admin dashboard, so load that page on demand instead of
// adding the chart library to every visitor's initial bundle.
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));

// Built pages per area, keyed by sidebar path ('' = dashboard home).
// Sidebar items without an entry here show a placeholder.
const BUILT_PAGES = {
  customer: {
    '': CustomerOverview,
    quote: QuotePage,
    orders: Orders,
    payments: Payments,
    wallet: Wallet,
    tickets: CustomerTickets,
    warranty: CustomerWarranty,
    receipts: CustomerReceipts,
    'service-history': CustomerServiceHistory,
    reviews: CustomerReviews,
    assistant: CustomerAssistant,
    'visit-us': CustomerVisitUs,
    profile: Profile,
  },
  technician: {
    '': TechnicianDashboard,
    schedule: TechnicianSchedule,
    jobs: TechnicianJobs,
    availability: TechnicianAvailability,
    ratings: TechnicianRatings,
    profile: Profile,
  },
  admin: {
    '': AdminDashboard,
    orders: AdminOrders,
    payments: AdminPayments,
    scheduling: AdminScheduling,
    inventory: AdminInventory,
    technicians: AdminTechnicians,
    customers: AdminCustomers,
    quotations: AdminQuotations,
    settings: AdminSettings,
    'whatsapp-outbox': AdminWhatsAppOutbox,
    'whatsapp-simulator': AdminWhatsAppSimulator,
    tickets: AdminTickets,
    reviews: AdminReviews,
    warranties: AdminWarranties,
    'knowledge-base': AdminKnowledgeBase,
    profile: Profile,
  },
};

// Routes that are not sidebar items.
const EXTRA_ROUTES = {
  customer: [
    { path: 'orders/new', Component: NewOrder },
    { path: 'orders/:orderId', Component: OrderDetail },
    { path: 'orders/:orderId/payment', Component: Payment },
    { path: 'tickets/new', Component: NewTicket },
    { path: 'tickets/:ticketId', Component: CustomerTicketDetail },
  ],
  admin: [
    { path: 'orders/:orderId', Component: AdminOrderDetail },
    { path: 'customers/:id', Component: AdminCustomerDetail },
    { path: 'tickets/:ticketId', Component: AdminTicketDetail },
  ],
  technician: [{ path: 'jobs/:jobId', Component: TechnicianJobDetail }],
};

// Builds the protected routes for one interface (customer, technician or admin).
function areaRoutes(area) {
  const { base, nav } = AREAS[area];
  const built = BUILT_PAGES[area] || {};
  const page = (item) => {
    const Built = built[item.path];
    return Built ? (
      <Suspense fallback={<div className="card text-sm text-mist-400">Loading page…</div>}><Built /></Suspense>
    ) : <Placeholder key={item.path || 'index'} item={item} isHome={!item.path} />;
  };
  // Built pages that have no sidebar item (e.g. Profile, opened from the sidebar footer card).
  const navPaths = new Set(nav.map((item) => item.path));
  const pagesWithoutNavItem = Object.keys(built).filter((path) => !navPaths.has(path));

  return (
    <Route
      path={base}
      element={
        <ProtectedRoute roles={[area]}>
          <DashboardLayout area={area} />
        </ProtectedRoute>
      }
    >
      {nav.map((item) =>
        item.path ? <Route key={item.path} path={item.path} element={page(item)} /> : <Route key="index" index element={page(item)} />,
      )}
      {pagesWithoutNavItem.map((path) => (
        <Route key={path} path={path} element={page({ path })} />
      ))}
      {(EXTRA_ROUTES[area] || []).map(({ path, Component, item }) => {
        if (Component) return <Route key={path} path={path} element={<Component />} />;
        const parent = nav.find((n) => path.startsWith(`${n.path}/`));
        return <Route key={path} path={path} element={<Placeholder key={path} item={{ ...item, icon: parent?.icon || nav[0].icon }} />} />;
      })}
      <Route path="*" element={<NotFound />} />
    </Route>
  );
}

// Moves old /admin bookmarks on the customer domain to the dedicated admin origin.
function AdminPortalRedirect() {
  const location = useLocation();
  useEffect(() => {
    window.location.replace(adminPortalUrl(`${location.pathname}${location.search}${location.hash}`));
  }, [location.hash, location.pathname, location.search]);
  return <Spinner fullScreen label="Opening the Admin Portal…" />;
}

// All routes of the app: public pages first, then the three logged-in interfaces.
export default function App() {
  // The admin origin intentionally mounts no public/customer routes. Its localStorage is
  // therefore isolated from the customer session on the main domain.
  if (isAdminPortal()) {
    return (
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        {areaRoutes('admin')}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="packages" element={<Packages />} />
        <Route path="estimate" element={<Estimate />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="terms" element={<Terms />} />
        {/* About, FAQ and Contact are home page sections now; old URLs jump to them */}
        <Route path="about" element={<Navigate to="/#about" replace />} />
        <Route path="faq" element={<Navigate to="/#faq" replace />} />
        <Route path="contact" element={<Navigate to="/#contact" replace />} />
        <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="*" element={<NotFound />} />
      </Route>
      {/* Printable documents: outside the dashboard frame, light "paper" in both themes */}
      <Route path="/customer/warranty/:id/print" element={<ProtectedRoute roles={['customer']}><PrintWarranty /></ProtectedRoute>} />
      <Route path="/customer/receipts/:receiptNo/print" element={<ProtectedRoute roles={['customer']}><PrintReceipt /></ProtectedRoute>} />
      {areaRoutes('customer')}
      {areaRoutes('technician')}
      {hasDedicatedAdminPortal()
        ? <Route path="/admin/*" element={<AdminPortalRedirect />} />
        : areaRoutes('admin')}
    </Routes>
  );
}
