// Customer Assistant page: saved RAG conversation, account-aware answers, source labels and
// an explicit customer-confirmed handoff to the existing support-ticket workflow.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ExternalLink, LifeBuoy, MessageCircle, Plus, Send, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { ORDER_STATUS_LABELS } from '../../lib/format.js';
import { Alert, Badge, ErrorState, LoadingState } from '../../components/ui.jsx';
import StreamingText from '../../components/StreamingText.jsx';
import { LogoMark } from '../../components/Logo.jsx';

const STARTERS = [
  'What is the status of my latest order?',
  'Is my solar system warranty active?',
  'How should I safely maintain my solar panels?',
  'My inverter is showing an error. What should I do?',
];

// One message bubble with optional knowledge-source labels.
function Message({ message, streaming = false, onStreamComplete }) {
  const mine = message.role === 'user';
  const system = message.role === 'system';
  if (system) {
    const ticketId = message.text.match(/TK-\d{4}-\d{4,}/)?.[0];
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-leaf-500/30 bg-leaf-500/10 px-4 py-3 text-center text-sm text-leaf-fg">
        {message.text}{ticketId && <Link to={`/customer/tickets/${ticketId}`} className="ml-2 font-semibold underline">Open ticket</Link>}
      </div>
    );
  }
  return (
    <div className={`flex gap-2.5 sm:gap-3 ${mine ? 'justify-end' : 'justify-start'}`}>
      {!mine && <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-leaf-500/25 bg-navy-950/75 shadow-sm"><LogoMark className="h-8 w-8" /></div>}
      <div className={`min-w-0 max-w-[88%] rounded-2xl px-4 py-3.5 text-sm leading-7 shadow-sm sm:max-w-[76%] sm:px-5 ${mine ? 'rounded-tr-md bg-linear-to-br from-leaf-500 to-leaf-600 text-ink' : 'rounded-tl-md border border-white/8 bg-navy-950/55 text-mist-200'}`}>
        <StreamingText text={message.text} active={streaming} onComplete={onStreamComplete} />
        {!mine && !streaming && message.sources?.length > 0 && (
          <div className="mt-3 border-t border-white/10 pt-2">
            <p className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-mist-500">Sources</p>
            <div className="flex flex-wrap gap-1.5">{message.sources.map((source) => <Badge key={source} tone="gray">{source}</Badge>)}</div>
          </div>
        )}
      </div>
      {mine && <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-solar-500/20 bg-solar-500/12 text-solar-fg"><UserRound className="h-4 w-4" /></div>}
    </div>
  );
}

// Full customer chat experience, including a confirmed ticket handoff when suggested.
export default function CustomerAssistant() {
  const { data, error, loading, reload } = useApiData('/customer/assistant');
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState([]);
  const [orders, setOrders] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [escalation, setEscalation] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [streamingKey, setStreamingKey] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    if (!data) return;
    setSessionId(data.session?._id || '');
    setMessages(data.session?.messages || []);
    setEscalation(data.session?.pendingEscalation || null);
    setOrders(data.orders || []);
    const suggestedCode = data.session?.pendingEscalation?.relatedOrderCode;
    setSelectedOrder(data.orders.find((order) => order.orderCode === suggestedCode)?.id || (data.orders.length === 1 ? data.orders[0].id : ''));
  }, [data]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, busy]);

  useEffect(() => {
    if (!streamingKey) return undefined;
    const timer = window.setInterval(() => endRef.current?.scrollIntoView({ block: 'nearest' }), 140);
    return () => window.clearInterval(timer);
  }, [streamingKey]);

  // Sends a question and appends the saved assistant response.
  async function send(text = input) {
    const clean = text.trim();
    if (clean.length < 2 || busy || streamingKey) return;
    setBusy(true);
    setNotice(null);
    setEscalation(null);
    setSuggestions([]);
    setInput('');
    setMessages((current) => [...current, { role: 'user', text: clean, at: new Date().toISOString() }]);
    try {
      const result = await api('/customer/assistant/messages', { method: 'POST', body: { ...(sessionId ? { sessionId } : {}), message: clean } });
      setSessionId(result.sessionId);
      const replyKey = `reply-${Date.now()}`;
      setMessages((current) => [...current, { ...result.message, streamKey: replyKey }]);
      setStreamingKey(replyKey);
      setEscalation(result.escalation);
      setSuggestions(result.suggestedQuestions || []);
      if (result.escalation?.relatedOrderCode) {
        const match = orders.find((order) => order.orderCode === result.escalation.relatedOrderCode);
        if (match) setSelectedOrder(match.id);
      } else if (orders.length === 1) setSelectedOrder(orders[0].id);
    } catch (err) {
      setMessages((current) => current.filter((message, index) => !(index === current.length - 1 && message.role === 'user' && message.text === clean)));
      setInput(clean);
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Starts a separate saved conversation.
  async function newConversation() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await api('/customer/assistant/sessions', { method: 'POST' });
      setSessionId(result.session._id);
      setMessages(result.session.messages);
      setEscalation(null);
      setSuggestions([]);
      setStreamingKey('');
      setInput('');
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Confirms the support handoff for the chosen customer-owned order.
  async function createTicket() {
    if (!selectedOrder) {
      setNotice({ type: 'error', text: 'Choose the order this problem is about.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const result = await api('/customer/assistant/escalate', { method: 'POST', body: { sessionId, orderId: selectedOrder } });
      setMessages((current) => [...current, result.message]);
      setEscalation(null);
      setNotice({ type: 'success', text: result.duplicate ? `Your report was added to ${result.ticket.ticketId}.` : `${result.ticket.ticketId} was created successfully.` });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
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

  return (
    <div className="sc-assistant-page">
      <div className="sc-assistant-header mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label-caps">SolarCare Assistant</p>
          <h1 className="accent-underline mt-2 text-3xl font-semibold">Ask about your solar journey</h1>
          <p className="mt-4 max-w-2xl text-mist-300">Get answers from approved SolarCare guides and your own account records. Support tickets are created only with your confirmation.</p>
        </div>
        <button type="button" className="btn-ghost shrink-0" onClick={newConversation} disabled={busy || Boolean(streamingKey)}><Plus className="h-4 w-4" />New conversation</button>
      </div>
      {loading && <LoadingState label="Loading conversation…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <div className="space-y-5">
          <section className="sc-assistant-chat card flex min-h-[660px] min-w-0 flex-col overflow-hidden p-0 sm:min-h-[720px]">
            <div className="flex items-center justify-between gap-4 border-b border-white/8 bg-linear-to-r from-leaf-500/8 via-transparent to-solar-500/5 px-4 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-leaf-500 to-leaf-600 text-ink shadow-lg shadow-leaf-500/15"><Sparkles className="h-5 w-5" /></div>
                <div className="min-w-0"><h2 className="font-semibold">SolarCare support</h2><p className="truncate text-sm text-mist-400">Knowledge base + your account details</p></div>
              </div>
              <span className="hidden items-center gap-2 rounded-full border border-leaf-500/20 bg-leaf-500/8 px-3 py-1.5 text-xs text-leaf-fg sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-leaf-500" />Account-aware</span>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-6 sm:px-6" aria-live="polite">
              <div className="mx-auto w-full max-w-6xl space-y-5">
              {messages.length === 0 && (
                <div className="mx-auto max-w-xl py-8 text-center">
                  <MessageCircle className="mx-auto h-10 w-10 text-leaf-fg" />
                  <h2 className="mt-4 text-lg font-semibold">Assalam-o-Alaikum!</h2>
                  <p className="mt-2 text-sm text-mist-400">Ask about orders, payment status, warranty, maintenance or a system problem.</p>
                  <div className="mt-5 grid gap-2 sm:grid-cols-2">{STARTERS.map((starter) => <button key={starter} type="button" onClick={() => send(starter)} className="rounded-xl border border-white/10 p-3 text-left text-sm text-mist-300 transition hover:border-leaf-500/40 hover:bg-leaf-500/5">{starter}</button>)}</div>
                </div>
              )}
              {messages.map((message, index) => <Message key={`${message.at || 'message'}-${index}`} message={message} streaming={message.streamKey === streamingKey} onStreamComplete={() => setStreamingKey('')} />)}
              {busy && <div className="flex items-center gap-3 text-sm text-mist-400"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-leaf-500/25 bg-navy-950/75"><LogoMark className="h-7 w-7" /></span><span className="animate-pulse">Checking your account and approved guides…</span></div>}
              {escalation && !streamingKey && (
                <div className={`rounded-2xl border p-4 sm:ml-11 ${escalation.needsTechnician ? 'border-solar-500/35 bg-solar-500/8' : 'border-sky-500/35 bg-sky-500/8'}`}>
                  <div className="flex items-start gap-3">
                    {escalation.needsTechnician ? <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-solar-fg" /> : <LifeBuoy className="mt-0.5 h-5 w-5 shrink-0 text-sky-fg" />}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold">Would you like SolarCare support to take over?</h3>
                      <p className="mt-1 text-sm text-mist-300">{escalation.reason}</p>
                      {orders.length ? (
                        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                          <select className="input min-w-0 flex-1" value={selectedOrder} onChange={(e) => setSelectedOrder(e.target.value)} aria-label="Order for support ticket">
                            <option value="">Choose an order</option>
                            {orders.map((order) => <option key={order.id} value={order.id}>{order.orderCode} · {order.system}</option>)}
                          </select>
                          <button type="button" className="btn-primary shrink-0" onClick={createTicket} disabled={busy || !selectedOrder}>Create support ticket</button>
                        </div>
                      ) : <p className="mt-3 text-sm text-mist-400">A support ticket needs a SolarCare order. <Link to="/customer/quote" className="font-semibold text-leaf-fg underline">Start with a quote</Link>.</p>}
                    </div>
                  </div>
                </div>
              )}
              {suggestions.length > 0 && !escalation && !streamingKey && <div className="flex flex-wrap gap-2 sm:ml-11">{suggestions.map((suggestion) => <button key={suggestion} type="button" className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-mist-300 hover:border-leaf-500/40" onClick={() => send(suggestion)}>{suggestion}</button>)}</div>}
              <div ref={endRef} />
              </div>
            </div>

            <div className="border-t border-white/8 bg-navy-950/20 p-3 sm:p-5">
              <div className="mx-auto w-full max-w-6xl">
                {notice && <Alert type={notice.type} className="mb-3">{notice.text}</Alert>}
                <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-navy-950/45 p-2 shadow-inner transition focus-within:border-leaf-500/40 focus-within:ring-2 focus-within:ring-leaf-500/10">
                  <textarea className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-white outline-none placeholder:text-mist-500" rows={1} maxLength={1000} placeholder="Ask about your order, warranty or solar system…" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown} disabled={busy || Boolean(streamingKey)} aria-label="Message" />
                  <button type="button" className="btn-primary h-11 shrink-0 rounded-xl px-3.5 sm:px-5" onClick={() => send()} disabled={busy || Boolean(streamingKey) || input.trim().length < 2} aria-label="Send message"><Send className="h-4 w-4" /><span className="hidden sm:inline">Send</span></button>
                </div>
                <p className="mt-2 text-center text-xs text-mist-500">For immediate fire, smoke or electric-shock danger, leave the area and contact local emergency services.</p>
              </div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
            <section className="card flex min-w-0 flex-col justify-between gap-4 border-leaf-500/15 bg-linear-to-br from-leaf-500/8 to-navy-800/70 p-5 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-leaf-500/12 text-leaf-fg"><Sparkles className="h-4 w-4" /></div><div><h2 className="text-sm font-semibold">Your systems</h2><p className="text-xs text-mist-400">Account context available to the assistant</p></div></div>
                {orders.length ? (
                  <div className="mt-4 flex flex-wrap gap-2">{orders.slice(0, 3).map((order) => <Link key={order.id} to={`/customer/orders/${order.orderCode}`} className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-white/8 bg-navy-950/35 px-3 py-2 transition hover:border-leaf-500/35"><span className="text-sm font-semibold">{order.orderCode}</span><span className="hidden max-w-40 truncate text-xs text-mist-400 sm:inline">{order.system}</span><Badge tone="sky">{ORDER_STATUS_LABELS[order.status] || order.status}</Badge></Link>)}</div>
                ) : <p className="mt-3 text-sm text-mist-400">No orders yet. The assistant can still answer from approved SolarCare guides.</p>}
              </div>
              <Link to="/customer/orders" className="btn-ghost shrink-0 px-4">View all orders <ExternalLink className="h-4 w-4" /></Link>
            </section>
            <Alert type="info" className="h-full items-center">Answers use approved SolarCare content. Equipment-specific instructions should always come from the manufacturer manual or a qualified technician.</Alert>
          </div>
        </div>
      )}
    </div>
  );
}
