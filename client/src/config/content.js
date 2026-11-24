// Static public-site content (home page steps and FAQ).
import { Calculator, ClipboardCheck, Wrench, LifeBuoy, BarChart3 } from 'lucide-react';

// "How it works" — the five stages from the project proposal.
export const HOW_IT_WORKS = [
  {
    icon: Calculator,
    title: 'Assess',
    text: 'Enter your monthly units and appliances in the Smart Requirement Form and get a recommended system size and approximate price.',
  },
  {
    icon: ClipboardCheck,
    title: 'Quote & Order',
    text: 'Save your quote, choose your installation address and preferred date, and get a unique order ID instantly.',
  },
  {
    icon: Wrench,
    title: 'Verify & Install',
    text: 'Submit your advance payment proof. Once verified, the right technician is scheduled and you can track every step.',
  },
  {
    icon: LifeBuoy,
    title: 'Support & Service',
    text: 'AI support on the website and WhatsApp, complaint tickets, service visits and your warranty — all in one place.',
  },
  {
    icon: BarChart3,
    title: 'Retain & Analyze',
    text: 'Maintenance reminders, feedback after every visit, and analytics that keep our service improving.',
  },
];

// `advance` is filled in from the admin settings.
export const faqItems = (advance = 30) => [
  {
    q: 'How accurate is the online estimate?',
    a: 'The estimate uses your monthly units, appliances and roof area to recommend a system size and an approximate price. It is preliminary — the final design and price are confirmed after a free site inspection.',
  },
  {
    q: 'How much advance payment is needed?',
    a: `An advance of ${advance}% of the package price confirms your order. You pay by bank transfer, then submit the transaction reference and a screenshot in your account. Our team verifies it and you get an email confirmation.`,
  },
  {
    q: 'What is the difference between on-grid and hybrid systems?',
    a: 'On-grid systems feed your home and the grid during the day but have no battery. Hybrid systems include a lithium battery, so essential loads keep running during load-shedding.',
  },
  {
    q: 'What warranty do I get?',
    a: 'Each package lists its warranty: typically 10 years on panels, 5 years on the inverter and 1 year on installation work. Your warranty becomes active in your account as soon as the installation is completed.',
  },
  {
    q: 'Can you help with net-metering?',
    a: 'Yes. All our packages are net-metering ready, and we guide you through the application with your electricity distribution company.',
  },
  {
    q: 'What if my system has a problem?',
    a: 'Ask the SolarCare assistant on the website or WhatsApp. It suggests safe checks only — anything involving wiring, sparks, burning smells or inverter faults goes straight to a technician visit.',
  },
];
