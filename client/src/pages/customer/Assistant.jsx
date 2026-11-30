// Customer Assistant page: saved RAG conversation, account-aware answers, source labels and
// an explicit customer-confirmed handoff to the existing support-ticket workflow.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Bot, ExternalLink, LifeBuoy, MessageCircle, Plus, Send, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { ORDER_STATUS_LABELS } from '../../lib/format.js';
import { Alert, Badge, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

const STARTERS = [
  'What is the status of my latest order?',
  'Is my solar system warranty active?',
  'How should I safely maintain my solar panels?',
  'My inverter is showing an error. What should I do?',
];

// One message bubble with optional knowledge-source labels.
function Message({ message }) {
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
      {!mine && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-leaf-500/15 text-leaf-fg"><Bot className="h-4 w-4" /></div>}
      <div className={`min-w-0 max-w-[88%] rounded-2xl px-3.5 py-3 text-sm leading-relaxed sm:max-w-[78%] sm:px-4 ${mine ? 'rounded-tr-sm bg-leaf-600 text-ink' : 'rounded-tl-sm bg-navy-950/70 text-mist-200 ring-1 ring-white/8'}`}>
        <p className="whitespace-pre-wrap wrap-break-word">{message.text}</p>
        {!mine && message.sources?.length > 0 && (
          <div className="mt-3 border-t border-white/10 pt-2">
            <p className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-mist-500">Sources</p>
            <div className="flex flex-wrap gap-1.5">{message.sources.map((source) => <Badge key={source} tone="gray">{source}</Badge>)}</div>
          </div>
        )}
      </div>
      {mine && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-solar-500/15 text-solar-fg"><UserRound className="h-4 w-4" /></div>}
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

  // Sends a question and appends the saved assistant response.
  async function send(text = input) {
    const clean = text.trim();
    if (clean.length < 2 || busy) return;
    setBusy(true);
    setNotice(null);
    setEscalation(null);
    setSuggestions([]);
    setInput('');
    setMessages((current) => [...current, { role: 'user', text: clean, at: new Date().toISOString() }]);
    try {
      const result = await api('/customer/assistant/messages', { method: 'POST', body: { ...(sessionId ? { sessionId } : {}), message: clean } });
      setSessionId(result.sessionId);
      setMessages((current) => [...current, result.message]);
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
    <div>
      <PageHeader
        label="SolarCare Assistant"
        title="Ask about your solar journey"
        subtitle="Get answers from approved SolarCare guides and your own account records. Support tickets are created only with your confirmation."
        actions={<button type="button" className="btn-ghost" onClick={newConversation} disabled={busy}><Plus className="h-4 w-4" />New conversation</button>}
      />
      {loading && <LoadingState label="Loading conversation…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_290px]">
          <section className="card flex min-h-[620px] min-w-0 flex-col p-0 sm:min-h-[680px]">
            <div className="flex items-center gap-3 border-b border-white/8 px-4 py-3.5 sm:px-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-leaf-500 to-leaf-600 text-ink"><Sparkles className="h-5 w-5" /></div>
              <div className="min-w-0"><h2 className="font-semibold">SolarCare support</h2><p className="truncate text-xs text-mist-400">Knowledge base + your account details</p></div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-3 py-5 sm:px-5" aria-live="polite">
              {messages.length === 0 && (
                <div className="mx-auto max-w-xl py-8 text-center">
                  <MessageCircle className="mx-auto h-10 w-10 text-leaf-fg" />
                  <h2 className="mt-4 text-lg font-semibold">Assalam-o-Alaikum!</h2>
                  <p className="mt-2 text-sm text-mist-400">Ask about orders, payment status, warranty, maintenance or a system problem.</p>
                  <div className="mt-5 grid gap-2 sm:grid-cols-2">{STARTERS.map((starter) => <button key={starter} type="button" onClick={() => send(starter)} className="rounded-xl border border-white/10 p-3 text-left text-sm text-mist-300 transition hover:border-leaf-500/40 hover:bg-leaf-500/5">{starter}</button>)}</div>
                </div>
              )}
              {messages.map((message, index) => <Message key={`${message.at || 'message'}-${index}`} message={message} />)}
              {busy && <div className="flex items-center gap-3 text-sm text-mist-400"><Bot className="h-4 w-4 text-leaf-fg" /><span className="animate-pulse">Checking your account and approved guides…</span></div>}
              {escalation && (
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
              {suggestions.length > 0 && !escalation && <div className="flex flex-wrap gap-2 sm:ml-11">{suggestions.map((suggestion) => <button key={suggestion} type="button" className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-mist-300 hover:border-leaf-500/40" onClick={() => send(suggestion)}>{suggestion}</button>)}</div>}
              <div ref={endRef} />
            </div>

            <div className="border-t border-white/8 p-3 sm:p-4">
              {notice && <Alert type={notice.type} className="mb-3">{notice.text}</Alert>}
              <div className="flex items-end gap-2">
                <textarea className="input max-h-32 min-h-11 resize-none" rows={1} maxLength={1000} placeholder="Ask a question…" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown} disabled={busy} aria-label="Message" />
                <button type="button" className="btn-primary h-11 shrink-0 px-3.5 sm:px-5" onClick={() => send()} disabled={busy || input.trim().length < 2} aria-label="Send message"><Send className="h-4 w-4" /><span className="hidden sm:inline">Send</span></button>
              </div>
              <p className="mt-2 text-center text-[0.68rem] text-mist-500">For immediate fire, smoke or electric-shock danger, leave the area and contact local emergency services.</p>
            </div>
          </section>

          <aside className="space-y-4">
            <div className="card p-4">
              <h2 className="text-sm font-semibold">Your systems</h2>
              {orders.length ? <div className="mt-3 space-y-3">{orders.slice(0, 4).map((order) => <Link key={order.id} to={`/customer/orders/${order.orderCode}`} className="block rounded-xl border border-white/8 p-3 transition hover:border-leaf-500/35"><p className="text-sm font-semibold">{order.orderCode}</p><p className="mt-0.5 truncate text-xs text-mist-400">{order.system}</p><Badge tone="sky">{ORDER_STATUS_LABELS[order.status] || order.status}</Badge></Link>)}</div> : <p className="mt-2 text-sm text-mist-400">No orders yet.</p>}
              <Link to="/customer/orders" className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-leaf-fg">View all orders <ExternalLink className="h-3.5 w-3.5" /></Link>
            </div>
            <Alert type="info">Answers use approved SolarCare content. Equipment-specific instructions should always come from the manufacturer manual or a qualified technician.</Alert>
          </aside>
        </div>
      )}
    </div>
  );
}
