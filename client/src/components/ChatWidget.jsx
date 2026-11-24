// Floating chat button shown on public and customer pages (public + customer interfaces).
// The Gemini-powered assistant is connected on Day 3; for now it shows a welcome message.
import { useState } from 'react';
import { MessageCircle, X, Sparkles } from 'lucide-react';
import { LogoMark } from './Logo.jsx';

// Floating assistant button shown on every page. The Gemini RAG bot is wired in on Day 3.
export default function ChatWidget() {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div className="card w-80 p-0" role="dialog" aria-label="SolarCare assistant">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2">
              <LogoMark className="h-7 w-7" />
              <div>
                <p className="text-sm font-semibold text-white">SolarCare Assistant</p>
                <p className="text-xs text-leaf-fg">AI support</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-mist-400 hover:bg-white/10 hover:text-white" aria-label="Close chat">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-3 px-4 py-5 text-sm text-mist-300">
            <p className="rounded-xl rounded-tl-sm bg-navy-950/60 p-3">
              Assalam-o-Alaikum! I&apos;ll soon answer questions about packages, your orders, warranty and system
              troubleshooting.
            </p>
            <p className="flex items-center gap-2 text-xs text-mist-500">
              <Sparkles className="h-3.5 w-3.5 text-solar-fg" /> The AI assistant is being connected.
            </p>
          </div>
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-linear-to-br from-leaf-500 to-leaf-600 text-ink shadow-xl shadow-leaf-600/30 transition hover:scale-105"
        aria-label={open ? 'Close chat' : 'Open chat'}
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>
    </div>
  );
}
