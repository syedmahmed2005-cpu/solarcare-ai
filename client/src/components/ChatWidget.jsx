// Compact SolarCare Assistant floating launcher across public and authenticated pages.
// Loads the official Chatwoot website widget (with role identity sync) when configured,
// and falls back to the built-in role-aware drawer if Chatwoot is unavailable.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronRight, LogIn, Maximize2, MessageCircle, Plus, Send, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { ASSISTANT_ENDPOINTS, canUseAssistant, shouldUseChatwoot } from '../lib/chatWidgetPolicy.js';
import { useAuth, dashboardPathFor } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { LogoMark } from './Logo.jsx';
import { Alert, Spinner } from './ui.jsx';
import StreamingText from './StreamingText.jsx';

const CHATWOOT_BASE_URL = (import.meta.env.VITE_CHATWOOT_BASE_URL || '').trim().replace(/\/$/, '');
const CHATWOOT_WEBSITE_TOKEN = (import.meta.env.VITE_CHATWOOT_WEBSITE_TOKEN || '').trim();
const CHATWOOT_CONFIGURED = Boolean(CHATWOOT_BASE_URL && CHATWOOT_WEBSITE_TOKEN);

// The SolarCare chat button (it also opens Chatwoot, whose own bubble stays hidden).
const BUBBLE_SELECTOR = '.sc-chat-launcher';
const CONTROL_SELECTOR = 'a[href], button, input, select, textarea, summary, label';

// Phones: hides the chat button (data-chat-bubble="aside" on <html>, styled in index.css) while
// a button, link or form field is under it, so it never blocks one. It returns over plain content.
// On pages without the widget, Chatwoot's bubble stays in the page, so it is switched off there.
function useChatBubbleStepsAside() {
  const { pathname } = useLocation();

  useEffect(() => {
    const root = document.documentElement;
    const phone = window.matchMedia('(max-width: 767px)');
    let frame = 0;
    function update() {
      frame = 0;
      const bubble = phone.matches && document.querySelector(BUBBLE_SELECTOR);
      const spot = bubble && bubble.getBoundingClientRect();
      const blocked = Boolean(spot?.width) && [...document.querySelectorAll(CONTROL_SELECTOR)].some((control) => {
        if (control.closest('.woot-widget-bubble, .woot--bubble-holder, .sc-chat-launcher, .sc-chat-drawer')) return false;
        const box = control.getBoundingClientRect();
        return box.width > 0 && box.left < spot.right && box.right > spot.left && box.top < spot.bottom && box.bottom > spot.top;
      });
      root.dataset.chatBubble = blocked ? 'aside' : 'on';
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    // Content that loads later (or opens) changes the page height.
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('chatwoot:ready', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('chatwoot:ready', schedule);
      root.dataset.chatBubble = 'off';
    };
  }, [pathname]);
}

const QUICK_QUESTIONS = [
  'What is my latest order status?',
  'Is my warranty active?',
  'How should I maintain my panels?',
];

const ROLE_QUESTIONS = {
  customer: QUICK_QUESTIONS,
  technician: ['What appointments do I have today?', 'Show my appointments tomorrow.', 'How many overdue jobs do I have?'],
  admin: ["Give me today's operations summary.", "Show tomorrow's appointments.", 'How many payments and low-stock items need attention?'],
};

const ROLE_INTRO = {
  customer: 'Ask me about your SolarCare orders, warranty, maintenance or a system problem.',
  technician: 'Ask about your assigned appointments, schedule, upcoming work or overdue jobs.',
  admin: 'Ask for dated operational summaries, appointments, payments, tickets or inventory attention.',
};

// Shared SolarCare-branded launcher for both Chatwoot and the built-in fallback.
function SolarCareLauncher({ onClick, disabled = false }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="sc-chat-launcher fixed bottom-5 right-5 z-40 flex h-16 w-16 items-center justify-center rounded-full border border-leaf-400/35 bg-linear-to-br from-leaf-400 to-leaf-600 shadow-xl shadow-leaf-700/30 ring-4 ring-white/70 transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf-500 disabled:cursor-wait disabled:opacity-70 dark:ring-navy-900/80" aria-label="Open SolarCare Assistant">
      <LogoMark className="h-12 w-12 drop-shadow-[0_5px_9px_rgba(0,0,0,0.26)]" />
    </button>
  );
}

// One compact chat bubble for the drawer.
function DrawerMessage({ message, streaming = false, onStreamComplete }) {
  const mine = message.role === 'user';
  if (message.role === 'system') return <p className="mx-auto max-w-[90%] rounded-xl bg-leaf-500/10 px-3 py-2 text-center text-xs text-leaf-fg">{message.text}</p>;
  return (
    <div className={`flex gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
      {!mine && <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-leaf-500/25 bg-navy-950/75"><LogoMark className="h-6 w-6" /></span>}
      <div className={`max-w-[82%] rounded-2xl px-3 py-2.5 text-sm leading-5 ${mine ? 'rounded-tr-sm bg-leaf-600 text-ink' : 'rounded-tl-sm bg-navy-950/65 text-mist-200 ring-1 ring-white/8'}`}>
        <StreamingText text={message.text} active={streaming} onComplete={onStreamComplete} />
        {!mine && !streaming && message.sources?.length > 0 && <p className="mt-2 border-t border-white/8 pt-1.5 text-[0.65rem] text-mist-500">Sources: {message.sources.join(', ')}</p>}
      </div>
    </div>
  );
}

// Loads the Chatwoot website widget SDK and syncs signed-in customer identity.
function ChatwootWidget({ user, onError }) {
  const { theme } = useTheme();
  const [ready, setReady] = useState(() => Boolean(window.$chatwoot));
  const lastUserIdRef = useRef(null);

  useEffect(() => {
    window.chatwootSettings = {
      position: 'right',
      type: 'standard',
      launcherTitle: 'Chat with SolarCare',
      hideMessageBubble: true,
      showUnreadMessagesDialog: false,
      darkMode: theme === 'dark' ? 'dark' : 'light',
    };
  }, [theme]);

  useEffect(() => {
    // Never leave the launcher disabled forever when the third-party SDK stalls.
    const readyTimeout = window.setTimeout(() => {
      if (!window.$chatwoot) onError();
    }, 8000);
    const onReady = () => {
      window.clearTimeout(readyTimeout);
      setReady(true);
      window.$chatwoot?.toggleBubbleVisibility?.('hide');
    };
    const runChatwoot = () => {
      if (!window.chatwootSDK || window.__solarcareChatwootStarted) return;
      window.__solarcareChatwootStarted = true;
      try {
        window.chatwootSDK.run({ websiteToken: CHATWOOT_WEBSITE_TOKEN, baseUrl: CHATWOOT_BASE_URL });
      } catch {
        window.__solarcareChatwootStarted = false;
        onError();
      }
    };
    window.addEventListener('chatwoot:ready', onReady);

    const existing = document.getElementById('chatwoot-sdk-script');
    if (existing) {
      if (window.chatwootSDK && !window.$chatwoot) {
        runChatwoot();
      } else if (window.$chatwoot) {
        onReady();
      }
    } else {
      const script = document.createElement('script');
      script.id = 'chatwoot-sdk-script';
      script.src = `${CHATWOOT_BASE_URL}/packs/js/sdk.js`;
      script.defer = true;
      script.async = true;
      script.onload = runChatwoot;
      script.onerror = () => onError();
      document.body.appendChild(script);
    }

    return () => {
      window.clearTimeout(readyTimeout);
      window.removeEventListener('chatwoot:ready', onReady);
    };
  }, [onError]);

  useEffect(() => {
    if (!ready || !window.$chatwoot) return undefined;
    if (!user) {
      if (lastUserIdRef.current) {
        window.$chatwoot.reset?.();
        lastUserIdRef.current = null;
      }
      return undefined;
    }
    if (lastUserIdRef.current === user._id) return undefined;
    let cancelled = false;
    api(ASSISTANT_ENDPOINTS.identity)
      .then((data) => {
        if (cancelled || !data?.identity || !window.$chatwoot) return;
        const { identifier, identifierHash, name, email, phoneNumber, role } = data.identity;
        // Staff context must never use an unsigned Chatwoot identity. The built-in
        // authenticated drawer remains fully functional when secure identity is absent.
        if ((role === 'admin' || role === 'technician') && !identifierHash) {
          onError();
          return;
        }
        window.$chatwoot.setUser(identifier, {
          name,
          email,
          ...(phoneNumber ? { phone_number: phoneNumber } : {}),
          ...(identifierHash ? { identifier_hash: identifierHash } : {}),
        });
        window.$chatwoot.setCustomAttributes?.({ role });
        lastUserIdRef.current = user._id;
      })
      .catch(() => onError());
    return () => { cancelled = true; };
  }, [onError, ready, user]);

  return <SolarCareLauncher disabled={!ready} onClick={() => window.$chatwoot?.toggle?.('open')} />;
}

// Floating button plus the fallback drawer (or Chatwoot SDK when configured).
export default function ChatWidget() {
  useChatBubbleStepsAside();
  const { user } = useAuth();
  const [chatwootFailed, setChatwootFailed] = useState(false);
  const handleChatwootError = useCallback(() => setChatwootFailed(true), []);
  const [open, setOpen] = useState(false);
  const [loadedFor, setLoadedFor] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [streamingKey, setStreamingKey] = useState('');
  const [escalation, setEscalation] = useState(null);
  const endRef = useRef(null);
  const isCustomer = user?.role === 'customer';
  const canChat = canUseAssistant(user?.role);
  const quickQuestions = ROLE_QUESTIONS[user?.role] || QUICK_QUESTIONS;
  const intro = ROLE_INTRO[user?.role] || ROLE_INTRO.customer;
  const useChatwoot = shouldUseChatwoot({ configured: CHATWOOT_CONFIGURED, failed: chatwootFailed, role: user?.role });

  // Loads this signed-in user's latest saved web conversation the first time the window opens.
  useEffect(() => {
    if (!open || !canChat || loadedFor === user._id) return undefined;
    let cancelled = false;
    setLoading(true);
    setNotice(null);
    api(ASSISTANT_ENDPOINTS.load)
      .then((data) => {
        if (cancelled) return;
        setSessionId(data.session?._id || '');
        setMessages(data.session?.messages || []);
        setEscalation(data.session?.pendingEscalation || null);
        setLoadedFor(user._id);
      })
      .catch((error) => !cancelled && setNotice({ type: 'error', text: error.message }))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [open, canChat, loadedFor, user?._id]);

  // Escape minimizes the window without losing the saved conversation.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [open, messages, busy]);

  useEffect(() => {
    if (!open || !streamingKey) return undefined;
    const timer = window.setInterval(() => endRef.current?.scrollIntoView({ block: 'nearest' }), 140);
    return () => window.clearInterval(timer);
  }, [open, streamingKey]);

  // Starts a separate conversation and keeps older sessions in the database.
  async function newConversation() {
    setBusy(true);
    setNotice(null);
    try {
      const data = await api(ASSISTANT_ENDPOINTS.sessions, { method: 'POST' });
      setSessionId(data.session._id);
      setMessages(data.session.messages);
      setSuggestions([]);
      setStreamingKey('');
      setEscalation(null);
      setInput('');
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  // Sends one message through the same backend used by the full Assistant page.
  async function send(text = input) {
    const clean = text.trim();
    if (!canChat || clean.length < 2 || busy || streamingKey) return;
    setBusy(true);
    setNotice(null);
    setSuggestions([]);
    setInput('');
    setMessages((current) => [...current, { role: 'user', text: clean, at: new Date().toISOString() }]);
    try {
      const data = await api(ASSISTANT_ENDPOINTS.messages, { method: 'POST', body: { ...(sessionId ? { sessionId } : {}), message: clean } });
      setSessionId(data.sessionId);
      const replyKey = `reply-${Date.now()}`;
      setMessages((current) => [...current, { ...data.message, streamKey: replyKey }]);
      setStreamingKey(replyKey);
      setSuggestions(data.suggestedQuestions || []);
      setEscalation(data.escalation);
    } catch (error) {
      setMessages((current) => current.filter((message, index) => !(index === current.length - 1 && message.role === 'user' && message.text === clean)));
      setInput(clean);
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  // Staff portals use the authenticated role-aware drawer directly. It is responsive,
  // cannot stall on a third-party SDK, and keeps operational data behind SolarCare auth.
  if (useChatwoot) {
    return <ChatwootWidget user={user} onError={handleChatwootError} />;
  }

  return (
    <>
      {open && (
        <aside className="sc-chat-drawer fixed bottom-4 right-4 z-50 flex h-[min(420px,calc(100dvh-6rem))] w-[min(320px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/12 bg-navy-900 shadow-2xl shadow-black/55 ring-1 ring-leaf-500/10 sm:bottom-5 sm:right-5 sm:h-[440px] sm:w-[330px]" role="region" aria-label="SolarCare Assistant chat window">
          <header className="flex items-center gap-2 border-b border-white/8 bg-navy-950/70 px-3 py-2.5 backdrop-blur">
            <div className="relative"><LogoMark className="h-8 w-8" /><Sparkles className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-navy-950 p-0.5 text-solar-fg" /></div>
            <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold">SolarCare Assistant</h2><p className="flex items-center gap-1.5 text-xs text-leaf-fg"><span className="h-1.5 w-1.5 rounded-full bg-leaf-500" />Ready to help</p></div>
            {canChat && <button type="button" onClick={newConversation} disabled={busy || Boolean(streamingKey)} className="rounded-lg p-1.5 text-mist-300 transition hover:bg-white/8 hover:text-white" aria-label="New conversation" title="New conversation"><Plus className="h-4 w-4" /></button>}
            {isCustomer && <Link to="/customer/assistant" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-mist-300 transition hover:bg-white/8 hover:text-white" aria-label="Expand assistant" title="Open full assistant"><Maximize2 className="h-4 w-4" /></Link>}
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-mist-300 transition hover:bg-white/8 hover:text-white" aria-label="Close assistant"><X className="h-4 w-4" /></button>
          </header>

          {!canChat ? (
            <div className="flex flex-1 flex-col items-center justify-center px-5 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-leaf-500/12 text-leaf-fg"><MessageCircle className="h-7 w-7" /></div>
              <h2 className="mt-4 text-lg font-semibold">Chat with SolarCare</h2>
              <p className="mt-2 max-w-xs text-sm leading-6 text-mist-400">Sign in as a customer to ask about your orders, warranty, maintenance and safe troubleshooting.</p>
              {user ? <Link to={dashboardPathFor(user.role)} className="btn-primary mt-6" onClick={() => setOpen(false)}>Return to your dashboard</Link> : <Link to="/login" state={{ from: '/customer/assistant' }} className="btn-primary mt-6" onClick={() => setOpen(false)}><LogIn className="h-4 w-4" />Log in to chat</Link>}
              {!user && <Link to="/register" state={{ from: '/customer/assistant' }} className="btn-ghost mt-2" onClick={() => setOpen(false)}>Create customer account</Link>}
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3" aria-live="polite">
                {loading && <div className="flex justify-center py-12"><Spinner label="Loading conversation…" /></div>}
                {!loading && messages.length === 0 && (
                  <div className="rounded-2xl border border-leaf-500/20 bg-leaf-500/6 p-3">
                    <p className="text-sm leading-6 text-mist-200">Assalam-o-Alaikum! {intro}</p>
                    <div className="mt-3 space-y-1.5">{quickQuestions.map((question) => <button key={question} type="button" onClick={() => send(question)} className="flex w-full items-center justify-between rounded-xl border border-white/8 bg-navy-950/35 px-3 py-2 text-left text-xs text-mist-300 transition hover:border-leaf-500/35"><span>{question}</span><ChevronRight className="h-3.5 w-3.5 shrink-0" /></button>)}</div>
                  </div>
                )}
                {messages.map((message, index) => <DrawerMessage key={`${message.at || 'message'}-${index}`} message={message} streaming={message.streamKey === streamingKey} onStreamComplete={() => setStreamingKey('')} />)}
                {busy && <div className="flex items-center gap-2 text-xs text-mist-400"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-leaf-500/25 bg-navy-950/75"><LogoMark className="h-6 w-6" /></span><span className="animate-pulse">Checking your authorised SolarCare data…</span></div>}
                {suggestions.length > 0 && !escalation && !streamingKey && <div className="flex flex-wrap gap-1.5">{suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => send(suggestion)} className="rounded-full border border-white/10 px-2.5 py-1.5 text-[0.68rem] text-mist-300 hover:border-leaf-500/40">{suggestion}</button>)}</div>}
                {escalation && !streamingKey && <div className="rounded-xl border border-solar-500/30 bg-solar-500/8 p-3"><p className="text-xs leading-5 text-solar-fg-soft">{escalation.reason || 'SolarCare support should take over this case.'}</p><Link to="/customer/assistant" onClick={() => setOpen(false)} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-white">Continue in full assistant <Maximize2 className="h-3.5 w-3.5" /></Link></div>}
                <div ref={endRef} />
              </div>

              <footer className="border-t border-white/8 bg-navy-950/55 p-2.5">
                {notice && <Alert type={notice.type} className="mb-2">{notice.text}</Alert>}
                <div className="flex items-end gap-2">
                  <textarea className="input max-h-24 min-h-10 resize-none py-2" rows={1} maxLength={1000} placeholder="Type a message…" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={onKeyDown} disabled={busy || loading || Boolean(streamingKey)} aria-label="Assistant message" />
                  <button type="button" className="btn-primary h-10 w-10 shrink-0 p-0" onClick={() => send()} disabled={busy || loading || Boolean(streamingKey) || input.trim().length < 2} aria-label="Send message"><Send className="h-4 w-4" /></button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 text-[0.65rem] text-mist-500"><span>Enter to send · Shift+Enter for a new line</span>{isCustomer && <Link to="/customer/assistant" onClick={() => setOpen(false)} className="shrink-0 font-semibold text-leaf-fg">Full view</Link>}</div>
              </footer>
            </>
          )}
        </aside>
      )}

      {!open && (
        <SolarCareLauncher onClick={() => setOpen(true)} />
      )}
    </>
  );
}
