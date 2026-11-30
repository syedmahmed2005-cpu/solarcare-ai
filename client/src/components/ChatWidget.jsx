// Floating assistant shortcut shown on public and customer pages. Signed-in customers open
// the full account-aware assistant; visitors are directed to login first.
import { useState } from 'react';
import { MessageCircle, X, Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import { LogoMark } from './Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

// Floating assistant button shown on every page. The Gemini RAG bot is wired in on Day 3.
export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const assistantPath = user?.role === 'customer' ? '/customer/assistant' : '/login';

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
              Assalam-o-Alaikum! Ask about SolarCare orders, warranty, maintenance and safe troubleshooting.
            </p>
            <p className="flex items-center gap-2 text-xs text-mist-500">
              <Sparkles className="h-3.5 w-3.5 text-solar-fg" /> Answers use approved guides and your account details.
            </p>
            <Link to={assistantPath} className="btn-primary w-full" onClick={() => setOpen(false)}>{user?.role === 'customer' ? 'Open assistant' : 'Log in to continue'}</Link>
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
