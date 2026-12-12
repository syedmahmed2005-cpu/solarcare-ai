import { useEffect, useRef, useState } from 'react';

// Reveals a newly received assistant reply at a readable ChatGPT-like pace.
// Saved conversation history renders immediately, and reduced-motion users do
// not receive the typing animation.
export default function StreamingText({ text = '', active = false, onComplete, className = '' }) {
  const [visibleLength, setVisibleLength] = useState(active ? 0 : text.length);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    if (!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisibleLength(text.length);
      if (active) completeRef.current?.();
      return undefined;
    }

    setVisibleLength(0);
    const duration = Math.min(5000, Math.max(1000, text.length * 8));
    const intervalMs = 18;
    const charactersPerTick = Math.max(1, Math.ceil(text.length / (duration / intervalMs)));
    const timer = window.setInterval(() => {
      setVisibleLength((current) => {
        const next = Math.min(text.length, current + charactersPerTick);
        if (next === text.length) {
          window.clearInterval(timer);
          window.setTimeout(() => completeRef.current?.(), 120);
        }
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [active, text]);

  const complete = visibleLength >= text.length;
  return (
    <p className={`whitespace-pre-wrap wrap-break-word ${className}`}>
      {text.slice(0, visibleLength)}
      {active && !complete && <span className="ml-0.5 inline-block h-[1.05em] w-0.5 translate-y-0.5 animate-pulse rounded-full bg-leaf-fg" aria-hidden="true" />}
    </p>
  );
}
