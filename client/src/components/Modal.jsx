// Dialog window used by admin pages (inventory, technicians). Closes on Escape or a
// click on the dark backdrop.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Renders the dialog; `wide` makes it larger.
export default function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Rendered on <body>: the page entrance animation puts a transform on the page, which would
  // otherwise place this fixed dialog relative to the whole page instead of the screen.
  return createPortal(
    <div className="sc-modal fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <button type="button" className="fixed inset-0 bg-black/60 light:bg-black/30" onClick={onClose} aria-label="Close dialog" />
      <div role="dialog" aria-modal="true" aria-label={title} className={`card relative w-full bg-navy-800 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-mist-400 hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
