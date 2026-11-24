import { Route, Routes } from 'react-router';
import PublicLayout from './layouts/PublicLayout.jsx';
import DashboardLayout from './layouts/DashboardLayout.jsx';
import ProtectedRoute, { GuestOnly } from './components/ProtectedRoute.jsx';
import Home from './pages/public/Home.jsx';
import InfoPage from './pages/public/InfoPage.jsx';
import NotFound from './pages/public/NotFound.jsx';
import Login from './pages/auth/Login.jsx';
import Register from './pages/auth/Register.jsx';
import Placeholder from './pages/Placeholder.jsx';
import { AREAS } from './config/navigation.js';

const PUBLIC_PAGES = [
  { path: 'packages', label: 'Our packages', title: 'Solar packages', text: 'Compare our 3, 5, 8, 10 and 15 kW systems with panels, inverter, battery and price.' },
  { path: 'estimate', label: 'Smart requirement form', title: 'Get your solar estimate', text: 'Enter your monthly units, appliances and roof area to get a recommended system size and approximate price — preliminary, subject to site inspection.' },
  { path: 'about', label: 'About us', title: 'About SolarCare', text: 'Who we are and how we install and care for solar systems across Lahore.' },
  { path: 'faq', label: 'Questions', title: 'Frequently asked questions', text: 'Answers about net-metering, batteries, warranty, payments and maintenance.' },
  { path: 'contact', label: 'Get in touch', title: 'Contact us', text: 'Reach our team by WhatsApp, email or the contact form.' },
];

// Extra routes that are not in the sidebar.
const EXTRA_ROUTES = {
  technician: [{ path: 'jobs/:jobId', item: { label: 'Job Detail', summary: 'Customer, address, map link, complaint summary and equipment for one job. Update status, upload photos and mark complete.', day: 2 } }],
};

function areaRoutes(area) {
  const { base, nav } = AREAS[area];
  const extra = EXTRA_ROUTES[area] || [];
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
        item.path ? (
          <Route key={item.path} path={item.path} element={<Placeholder key={item.path} item={item} />} />
        ) : (
          <Route key="index" index element={<Placeholder key="index" item={item} isHome />} />
        ),
      )}
      {extra.map(({ path, item }) => {
        const parent = nav.find((n) => path.startsWith(`${n.path}/`));
        return <Route key={path} path={path} element={<Placeholder key={path} item={{ ...item, icon: parent?.icon || nav[0].icon }} />} />;
      })}
      <Route path="*" element={<NotFound />} />
    </Route>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        {PUBLIC_PAGES.map(({ path, ...page }) => (
          <Route key={path} path={path} element={<InfoPage key={path} {...page} />} />
        ))}
        <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="*" element={<NotFound />} />
      </Route>
      {areaRoutes('customer')}
      {areaRoutes('technician')}
      {areaRoutes('admin')}
    </Routes>
  );
}
