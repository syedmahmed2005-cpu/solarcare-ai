// SolarCare logo (all interfaces): the sun + leaf SVG mark, the "SolarCare" wordmark
// and the combined linked logo used in headers and sidebars.
import { useId } from 'react';
import { Link } from 'react-router';

// Sun + leaf mark from the proposal cover: a solar-orange sun with rays,
// overlapped by a green leaf with a navy midrib.
export function LogoMark({ className = 'h-10 w-10' }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sun`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FBBF24" />
          <stop offset="1" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id={`${id}-leaf`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#22C55E" />
          <stop offset="1" stopColor="#10B981" />
        </linearGradient>
      </defs>
      <g stroke="#F59E0B" strokeWidth="3" strokeLinecap="round">
        <line x1="15.4" y1="36.6" x2="11.9" y2="40.1" />
        <line x1="11" y1="26" x2="6" y2="26" />
        <line x1="15.4" y1="15.4" x2="11.9" y2="11.9" />
        <line x1="26" y1="11" x2="26" y2="6" />
        <line x1="36.6" y1="15.4" x2="40.1" y2="11.9" />
      </g>
      <circle cx="26" cy="26" r="11" fill={`url(#${id}-sun)`} />
      <path
        d="M18 58 C16 40 32 28 58 24 C58 44 42 60 18 58 Z"
        fill={`url(#${id}-leaf)`}
        stroke="#0B1A2B"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M21.5 54.5 C32 47 42 38 53 28.5"
        fill="none"
        stroke="#0B1A2B"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}

// "Solar" in white/navy + "Care" in the green gradient.
export function Wordmark({ className = 'text-xl' }) {
  return (
    <span className={`font-display font-bold tracking-tight ${className}`}>
      <span className="text-white">Solar</span>
      <span className="text-gradient-care">Care</span>
    </span>
  );
}

// Mark + wordmark as a link (used in headers and sidebars).
export default function Logo({ to = '/', size = 'md', tagline = false }) {
  const mark = size === 'lg' ? 'h-14 w-14' : size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  const text = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-xl';
  return (
    <Link to={to} className="inline-flex items-center gap-2.5" aria-label="SolarCare home">
      <LogoMark className={mark} />
      <span className="flex flex-col leading-none">
        <Wordmark className={text} />
        {tagline && <span className="mt-1 text-[0.6rem] font-semibold uppercase tracking-[0.25em] text-mist-400">Intelligent Solar Solutions</span>}
      </span>
    </Link>
  );
}
