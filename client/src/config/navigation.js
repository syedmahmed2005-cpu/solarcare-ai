// Menus for the React app: public navbar links and the sidebar items of the customer,
// technician and admin interfaces (with a short description used by placeholder pages).
import {
  LayoutDashboard, Calculator, ClipboardList, CreditCard, ShieldCheck, Receipt, History,
  LifeBuoy, MessageCircle, Star, CalendarDays, CalendarClock, Briefcase, Users,
  FileText, Wrench, Boxes, UserCog, BookOpen, Settings, Sun,
  MapPinned, MessageSquare, Smartphone, WalletCards,
} from 'lucide-react';

// Public navbar links. `to` = a separate page (active by route);
// `section` = a section of the home page (active by scroll-spy, URL /#<section>).
export const PUBLIC_LINKS = [
  { to: '/', label: 'Home' },
  { section: 'about', label: 'About' },
  { section: 'how-it-works', label: 'How it works' },
  { to: '/packages', label: 'Packages' },
  { to: '/estimate', label: 'Get Estimate' },
  { section: 'faq', label: 'FAQ' },
  { section: 'contact', label: 'Contact' },
];

// Smoothly scrolls to a home page section. The offset for the sticky navbar comes from
// the section's `scroll-mt-20` class (CSS scroll-margin-top).
export function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export const AREAS = {
  customer: {
    title: 'Customer Portal',
    base: '/customer',
    nav: [
      { path: '', label: 'Overview', icon: LayoutDashboard, summary: 'Your orders, payment status and next steps at a glance.', day: 1 },
      { path: 'quote', label: 'Quote & Order', icon: Calculator, summary: 'Save a quote from the requirement form and place an order with your installation address and preferred date.', day: 1 },
      { path: 'orders', label: 'My Orders', icon: ClipboardList, summary: 'Track every order: Pending → Payment Verified → Scheduled → In Progress → Completed.', day: 1 },
      { path: 'payments', label: 'Payments', icon: CreditCard, summary: 'Enter the paid amount and upload a clear payment screenshot.', day: 1 },
      { path: 'wallet', label: 'Wallet', icon: WalletCards, summary: 'See verified payments, advance due and the full remaining balance for every order.', day: 1 },
      { path: 'warranty', label: 'Warranty', icon: ShieldCheck, summary: 'Warranty cards for your panels, inverter, battery and installation.', day: 2 },
      { path: 'receipts', label: 'Receipts', icon: Receipt, summary: 'Digital receipts for payments and completed installations.', day: 2 },
      { path: 'service-history', label: 'Service History', icon: History, summary: 'Every installation and service visit on your system.', day: 2 },
      { path: 'tickets', label: 'Support Tickets', icon: LifeBuoy, summary: 'Report a problem and follow its status until it is resolved.', day: 2 },
      { path: 'assistant', label: 'AI Assistant', icon: MessageCircle, summary: 'Chat with the SolarCare assistant, which knows your orders and warranty.', day: 3 },
      { path: 'reviews', label: 'Reviews', icon: Star, summary: 'Rate your installation or service visit with 1–5 stars and a written review.', day: 3 },
      { path: 'visit-us', label: 'Visit Us', icon: MapPinned, summary: 'Find the SolarCare customer office in Johar Town and plan your visit.', day: 3 },
    ],
  },
  technician: {
    title: 'Technician Portal',
    base: '/technician',
    nav: [
      { path: '', label: 'Dashboard', icon: Sun, summary: "Today's jobs, upcoming jobs, jobs completed this month and your rating.", day: 2 },
      { path: 'schedule', label: 'Schedule', icon: CalendarDays, summary: 'Upcoming jobs for the coming days and weeks.', day: 2 },
      { path: 'jobs', label: 'My Jobs', icon: Briefcase, summary: 'Job details with customer, address, map link, complaint summary and equipment. Update status, upload photos and mark complete.', day: 2 },
      { path: 'availability', label: 'Availability', icon: CalendarClock, summary: 'Set working days, hours and leave days.', day: 2 },
      { path: 'ratings', label: 'My Ratings', icon: Star, summary: 'Your customer ratings and feedback.', day: 3 },
    ],
  },
  admin: {
    title: 'Admin Panel',
    base: '/admin',
    nav: [
      { path: '', label: 'Dashboard', icon: LayoutDashboard, summary: 'Sales and revenue trends, daily orders, complaint resolution, technician workload and satisfaction.', day: 3 },
      { path: 'customers', label: 'Customers', icon: Users, summary: 'All customers with their orders, systems and tickets.', day: 2 },
      { path: 'quotations', label: 'Quotations', icon: FileText, alertKey: 'quotations', summary: 'Quotes created from the requirement form.', day: 2 },
      { path: 'orders', label: 'Orders', icon: ClipboardList, summary: 'Every order and its current status.', day: 2 },
      { path: 'payments', label: 'Payment Verification', icon: CreditCard, alertKey: 'payments', summary: 'Approve or reject advance payments with a reason.', day: 2 },
      { path: 'scheduling', label: 'Scheduling', icon: CalendarClock, alertKey: 'scheduling', summary: 'Suggested technician and earliest slot based on availability, area, skills and workload.', day: 2 },
      { path: 'inventory', label: 'Inventory', icon: Boxes, alertKey: 'inventory', summary: 'Stock, supplier companies, reorder quantities and automatic low-stock WhatsApp alerts.', day: 2 },
      { path: 'technicians', label: 'Technicians', icon: UserCog, summary: 'Register, edit, deactivate and restore technician accounts, WhatsApp numbers, skills, areas and availability.', day: 2 },
      { path: 'tickets', label: 'Tickets', icon: Wrench, alertKey: 'tickets', summary: 'Complaints, escalations, overdue alerts and duplicate merging.', day: 2 },
      { path: 'warranties', label: 'Warranties', icon: ShieldCheck, alertKey: 'warranties', summary: 'Active and expiring warranties.', day: 2 },
      { path: 'reviews', label: 'Ratings & Complaints', icon: Star, summary: 'Read all technician feedback, one-star complaints and five-star praise with AI summaries.', day: 3 },
      { path: 'knowledge-base', label: 'Knowledge Base', icon: BookOpen, alertKey: 'knowledgeBase', summary: 'Upload manuals, FAQs and policies for the AI assistant.', day: 3 },
      { path: 'whatsapp-outbox', label: 'WhatsApp Outbox', icon: MessageSquare, summary: 'Every WhatsApp message n8n sent or dry-ran, with status and filters.', day: 3 },
      { path: 'whatsapp-simulator', label: 'WhatsApp Simulator', icon: Smartphone, summary: 'Send test WhatsApp messages through n8n and see the bot replies and outbox entries.', day: 3 },
      { path: 'settings', label: 'Settings', icon: Settings, summary: 'Advance-payment %, package prices and WhatsApp numbers.', day: 2 },
    ],
  },
};
