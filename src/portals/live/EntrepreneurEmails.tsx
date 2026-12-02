import { useEffect, useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { EmptyState, Panel, PanelHeader } from "../../components/workspace/Panel";
import { apiRequest } from "../../lib/apiClient";

type Kind = "ALLOW" | "BLOCK";
type Entry = { id: string; email: string; createdAt: string; reason: string | null };
const url = "/api/admin/entrepreneur-emails";
const date = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

export function EntrepreneurEmails() {
  const [kind, setKind] = useState<Kind>("ALLOW");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<{ entries: Entry[]; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError("");
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ kind, search, page: String(page) });
      apiRequest<{ entries: Entry[]; total: number }>(url + "?" + query, { signal: controller.signal })
        .then(data => {
          if (controller.signal.aborted) return;
          if (!data.entries.length && page > 1) setPage(page - 1);
          else setResult(data);
        })
        .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [kind, search, page, revision]);
  async function save(event?: FormEvent, entry?: Entry) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (entry) await apiRequest(url + "/" + encodeURIComponent(entry.id), { method: "DELETE" });
      else {
        await apiRequest(url, { method: "POST", body: JSON.stringify({ kind, email, reason }) });
        setEmail(""); setReason(""); setSearch(""); setPage(1);
      }
      setNotice(entry ? `Removed ${entry.email}.` : "Email added.");
      setRevision(n => n + 1);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update this list."); }
    finally { setBusy(false); }
  }
  return <Panel><PanelHeader icon={ShieldCheck} eyebrow="Entrepreneur access" title="Approved and blocked emails" />
    <div className="filter-row">{(["ALLOW", "BLOCK"] as const).map(value => <button key={value} disabled={busy} type="button" className={`chip-button ${kind === value ? "selected" : ""}`} aria-pressed={kind === value}
      onClick={() => { setKind(value); setPage(1); setNotice(""); setReason(""); }}>{value === "ALLOW" ? "Whitelist" : "Blacklist"}</button>)}</div>
    <p>{kind === "ALLOW" ? "Approve an email before its owner registers or applies to sell." : "Blocking an email immediately revokes entrepreneur access, including for approved emails."}</p>
    <form className="workspace-stack" onSubmit={save}>
      <label>Email to {kind === "ALLOW" ? "approve" : "block"}<input type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>
      {kind === "BLOCK" && <label>Reason (optional)<input maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>}
      <button className="primary-button" disabled={busy}>Add email</button>
    </form>
    <label className="search-field">Search this list<input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
    {error && <p role="alert">{error} <button className="chip-button" onClick={() => setRevision(n => n + 1)}>Refresh</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!result && !error && <p role="status">Loading email addresses…</p>}
    {result && <><div className="directory-table">{result.entries.map(entry => <article className="directory-row" key={entry.id}>
      <div className="product-info"><strong>{entry.email}</strong><span>Added {date.format(new Date(entry.createdAt))} (Manila)</span>{entry.reason && <span>{entry.reason}</span>}</div>
      <button type="button" className="chip-button" disabled={busy} aria-label={`Remove ${entry.email}`} onClick={() => void save(undefined, entry)}>Remove</button>
    </article>)}</div>
    {!result.entries.length && <EmptyState text="No email addresses match this list." />}
    {result.total > 25 && <div className="toolbar-actions"><button className="chip-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {Math.ceil(result.total / 25)}</span><button className="chip-button" disabled={page * 25 >= result.total} onClick={() => setPage(page + 1)}>Next</button></div>}</>}
  </Panel>;
}
