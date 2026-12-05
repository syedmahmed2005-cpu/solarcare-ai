// Admin knowledge base (/admin/knowledge-base): creates or uploads approved documents,
// tracks Gemini indexing and tests the passages that the future chatbot will retrieve.
import { useState } from 'react';
import { BookOpen, ExternalLink, FileText, Plus, RefreshCw, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { api, useApiData } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import Modal from '../../components/Modal.jsx';
import FormField, { SelectField, TextAreaField } from '../../components/FormField.jsx';
import { Alert, Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui.jsx';

const TYPES = ['manual', 'faq', 'policy', 'guide', 'other'];
const STATUS_TONE = { processing: 'sky', indexed: 'green', failed: 'red' };

// Add/edit dialog. Editing loads the stored source text so re-indexing stays reproducible.
function DocumentDialog({ document, onSaved, onClose }) {
  const editing = Boolean(document);
  const detail = useApiData(editing ? `/admin/knowledge-base/${document._id}` : null);
  if (editing && detail.loading) return <Modal title="Edit knowledge document" onClose={onClose}><LoadingState /></Modal>;
  if (editing && detail.error) return <Modal title="Edit knowledge document" onClose={onClose}><ErrorState error={detail.error} onRetry={detail.reload} /></Modal>;
  return <DocumentForm initial={detail.data?.document || document} editing={editing} onSaved={onSaved} onClose={onClose} />;
}

// Text/file form. A PDF/TXT/MD upload is extracted and stored; pasted text stays editable.
function DocumentForm({ initial, editing, onSaved, onClose }) {
  const [form, setForm] = useState({ title: initial?.title || '', type: initial?.type || 'guide', content: initial?.content || '' });
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    setErrors((current) => ({ ...current, [event.target.name]: undefined }));
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (editing) {
        await api(`/admin/knowledge-base/${initial._id}`, { method: 'PATCH', body: form });
      } else {
        const body = new FormData();
        body.append('title', form.title);
        body.append('type', form.type);
        body.append('content', form.content);
        if (file) body.append('file', file);
        await api('/admin/knowledge-base', { method: 'POST', body });
      }
      onSaved(editing ? 'Knowledge document updated and indexed.' : 'Knowledge document added and indexed.');
    } catch (error) {
      setErrors(error.fieldErrors);
      setMessage(error.message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete “${initial.title}” and all of its searchable chunks? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await api(`/admin/knowledge-base/${initial._id}`, { method: 'DELETE' });
      onSaved('Knowledge document deleted.');
    } catch (error) {
      setMessage(error.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? `Edit ${initial.title}` : 'Add knowledge document'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {message && <Alert type="error">{message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <FormField label="Title" name="title" value={form.title} onChange={change} error={errors.title} placeholder="e.g. Inverter troubleshooting guide" />
          <SelectField label="Document type" name="type" value={form.type} onChange={change} error={errors.type}>
            {TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </SelectField>
        </div>
        {!editing && (
          <div>
            <label htmlFor="knowledge-file" className="field-label">Upload file (optional)</label>
            <input
              id="knowledge-file"
              className="input file:mr-3 file:rounded-lg file:border-0 file:bg-leaf-500/15 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-leaf-fg"
              type="file"
              accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
            <p className="mt-1.5 text-xs text-mist-500">PDF, TXT or Markdown up to 10 MB. An uploaded file is used instead of pasted text.</p>
          </div>
        )}
        <TextAreaField
          label={editing ? 'Approved source text' : 'Or paste approved text'}
          name="content"
          rows={16}
          value={form.content}
          onChange={change}
          error={errors.content}
          placeholder="Paste the FAQ, policy, manual or safety guidance here…"
          hint="The text is split into overlapping passages and indexed with Gemini embeddings."
        />
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {editing ? (
            <button type="button" className="btn-ghost text-danger-fg" onClick={remove} disabled={busy}>
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          ) : <span />}
          <button className="btn-primary" disabled={busy}>
            {busy ? 'Saving and indexing…' : editing ? 'Save and re-index' : 'Add and index'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Retrieval tester proves which passages will be supplied to the future chatbot.
function SearchTester() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(event) {
    event.preventDefault();
    if (query.trim().length < 3) return;
    setBusy(true);
    setError('');
    try {
      const data = await api('/admin/knowledge-base/search', { method: 'POST', body: { query, limit: 5 } });
      setResults(data.results);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-solar-500/10 p-2.5 text-solar-fg"><Sparkles className="h-5 w-5" /></div>
        <div>
          <h2 className="text-lg font-semibold">Test knowledge retrieval</h2>
          <p className="mt-1 text-sm text-mist-400">Ask a support question and inspect the exact passages that would ground the chatbot.</p>
        </div>
      </div>
      <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={search}>
        <input className="input flex-1" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. What should a customer do if wires are sparking?" aria-label="Knowledge search question" />
        <button className="btn-solar" disabled={busy || query.trim().length < 3}>{busy ? 'Searching…' : 'Search passages'}</button>
      </form>
      {error && <Alert type="error" className="mt-4">{error}</Alert>}
      {results?.length === 0 && <p className="mt-4 text-sm text-mist-400">No indexed passages found.</p>}
      {results?.length > 0 && (
        <div className="mt-5 space-y-3">
          {results.map((result, index) => (
            <article key={result.chunkId} className="rounded-xl border border-white/8 bg-navy-950/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white">{index + 1}. {result.document.title}</p>
                <Badge tone="sky">match {Math.round(result.score * 100)}%</Badge>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-mist-300">{result.text}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// Document register, starter content action and retrieval tester.
export default function AdminKnowledgeBase() {
  const [filters, setFilters] = useState({ q: '', type: '', status: '' });
  const [appliedSearch, setAppliedSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const [starterBusy, setStarterBusy] = useState(false);
  const query = new URLSearchParams(Object.entries({ ...filters, q: appliedSearch }).filter(([, value]) => value)).toString();
  const { data, error, loading, reload } = useApiData(`/admin/knowledge-base${query ? `?${query}` : ''}`);

  const saved = (message) => {
    setNotice(message);
    setDialog(null);
    reload();
  };

  async function installStarters() {
    setStarterBusy(true);
    setNotice('');
    try {
      const result = await api('/admin/knowledge-base/starter', { method: 'POST' });
      const parts = [];
      if (result.created.length) parts.push(`${result.created.length} starter document${result.created.length === 1 ? '' : 's'} added`);
      if (result.updated.length) parts.push(`${result.updated.length} starter document${result.updated.length === 1 ? '' : 's'} refreshed`);
      if (result.unchanged.length) parts.push(`${result.unchanged.length} already current`);
      if (result.failed.length) parts.push(`${result.failed.length} could not be indexed`);
      setNotice(parts.join(' · ') || 'Starter documents are already installed.');
      reload();
    } catch (err) {
      setNotice(`Starter documents could not be installed: ${err.message}`);
    } finally {
      setStarterBusy(false);
    }
  }

  async function reindex(document) {
    setNotice('');
    try {
      await api(`/admin/knowledge-base/${document._id}/reindex`, { method: 'POST' });
      setNotice(`${document.title} indexed successfully.`);
      reload();
    } catch (err) {
      setNotice(`Indexing failed: ${err.message}`);
      reload();
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        label="Knowledge Base"
        title="Approved support knowledge"
        subtitle="Create or upload the manuals, FAQs, policies and safety guides used to ground customer-support answers."
        actions={
          <>
            <button className="btn-ghost" onClick={installStarters} disabled={starterBusy}>
              <Sparkles className="h-4 w-4" /> {starterBusy ? 'Syncing starter guides…' : 'Sync starter guides'}
            </button>
            <button className="btn-primary" onClick={() => setDialog({ type: 'add' })}>
              <Plus className="h-4 w-4" /> Add document
            </button>
          </>
        }
      />

      {notice && <Alert type={notice.includes('failed') || notice.includes('could not') ? 'error' : 'success'}>{notice}</Alert>}

      <div className="card flex flex-col gap-3 p-4 lg:flex-row">
        <form
          className="relative flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedSearch(filters.q.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-500" />
          <input className="input pl-10" value={filters.q} onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))} placeholder="Search document titles…" aria-label="Search knowledge documents" />
        </form>
        <select className="input lg:w-44" value={filters.type} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))} aria-label="Document type">
          <option value="">All types</option>
          {TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
        <select className="input lg:w-44" value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} aria-label="Index status">
          <option value="">Any status</option>
          <option value="indexed">Indexed</option>
          <option value="processing">Processing</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {loading && <LoadingState label="Loading knowledge documents…" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data?.documents.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="No knowledge documents"
          text="Install the project-owned starter guides or add an approved manual, FAQ or policy."
          action={<button className="btn-primary" onClick={installStarters} disabled={starterBusy}>Sync starter guides</button>}
        />
      )}

      {data?.documents.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.documents.map((document) => (
            <article key={document._id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="rounded-xl bg-leaf-500/10 p-2.5 text-leaf-fg">
                    {document.sourceKind === 'file' ? <Upload className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-semibold text-white">{document.title}</h2>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge>{document.type}</Badge>
                      <Badge tone={STATUS_TONE[document.status]}>{document.status}</Badge>
                      {document.sourceKind === 'starter' && <Badge tone="sky">starter</Badge>}
                    </div>
                  </div>
                </div>
                <button className="btn-ghost px-3 py-2" onClick={() => setDialog({ type: 'edit', document })}>Edit</button>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div><p className="text-xs text-mist-500">Chunks</p><p className="mt-0.5 font-semibold text-white">{document.chunkCount || 0}</p></div>
                <div><p className="text-xs text-mist-500">Characters</p><p className="mt-0.5 font-semibold text-white">{(document.characterCount || 0).toLocaleString()}</p></div>
                <div><p className="text-xs text-mist-500">Updated</p><p className="mt-0.5 text-white">{formatDateTime(document.updatedAt)}</p></div>
              </div>
              {document.error && <Alert type="error" className="mt-4">{document.error}</Alert>}
              <div className="mt-4 flex flex-wrap gap-2">
                {document.sourceUrl && (
                  <a href={document.sourceUrl} target="_blank" rel="noreferrer" className="btn-ghost">
                    <ExternalLink className="h-4 w-4" /> Source file
                  </a>
                )}
                <button className="btn-ghost" onClick={() => reindex(document)}>
                  <RefreshCw className="h-4 w-4" /> Re-index
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <SearchTester />
      {dialog && <DocumentDialog document={dialog.document} onSaved={saved} onClose={() => setDialog(null)} />}
    </div>
  );
}
