import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Modal } from "../../components/workspace/Modal";
import { MessageCircle, Send } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/apiClient";

import type { ChatChannel, ChatNotice } from "../../lib/workspace";
export const ChatNotices = createContext<ChatNotice[]>([]);
type Message = { id: string; content: string; createdAt: string; recipientId: string; readAt: string | null; sender: { id: string; name: string } };
type Page = { peerId: string; viewerId: string; messages: Message[]; active: boolean; hasMore: boolean };
function mergeMessages(old: Message[], fresh: Message[]) {
  const rows = new Map(old.map(row => [row.id, row]));
  for (const row of fresh) rows.set(row.id, row);
  return [...rows.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function ChatNotifications() {
  const notices = useContext(ChatNotices);
  const [selected, setSelected] = useState<ChatNotice | null>(null);
  return <>
    {notices.length > 0 && <div className="row-actions" aria-live="polite">{notices.map(chat =>
      <button key={chat.orderId + chat.channel} className="secondary-button" type="button" onClick={() => setSelected(chat)}>
        <MessageCircle size={14} />{chat.count} unread in {chat.channel === "shop" ? "business" : "customer"} chat · #{chat.orderId.slice(-6).toUpperCase()}
      </button>
    )}</div>}
    {selected && <Modal title={selected.channel === "shop" ? "Business and courier chat" : "Customer and courier chat"} eyebrow={`Order #${selected.orderId.slice(-6).toUpperCase()}`} onClose={() => setSelected(null)}>
      <Conversation key={selected.orderId + selected.channel} path={`/api/chat/${encodeURIComponent(selected.orderId)}/${selected.channel}`} terminal={false} />
    </Modal>}
  </>;
}

export function TransactionChat({ orderId, channel, terminal, label }: { orderId: string; channel: ChatChannel; terminal: boolean; label: string }) {
  const notices = useContext(ChatNotices);
  const unread = notices.find(item => item.orderId === orderId && item.channel === channel)?.count ?? 0;
  const [open, setOpen] = useState(false);
  return <details className="order-conversation" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><MessageCircle size={14} />{label}{unread > 0 && <span className="message-count">{unread} unread</span>}</summary>
    {open && <Conversation key={orderId + channel} path={`/api/chat/${encodeURIComponent(orderId)}/${channel}`} terminal={terminal} />}
  </details>;
}

function Conversation({ path, terminal }: { path: string; terminal: boolean }) {
  const [rows, setRows] = useState<Message[]>([]);
  const [active, setActive] = useState(false);
  const [closed, setClosed] = useState(terminal);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [olderBusy, setOlderBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [connection, setConnection] = useState("");
  const [failure, setFailure] = useState("");
  const [visible, setVisible] = useState(false);
  const [viewer, setViewer] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const oldestLoaded = useRef(false);
  const currentPeer = useRef("");
  const lastLoaded = useRef("");
  useEffect(() => {
    const node = log.current!;
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(entries => { inView = entries[0].isIntersecting; update(); });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    const load = async () => {
      while (!abort.signal.aborted) {
        try {
          const page = await apiRequest<Page>(path, { signal: abort.signal });
          if (abort.signal.aborted) return;
          const reassigned = currentPeer.current !== page.peerId;
          const gap = page.hasMore && lastLoaded.current && !page.messages.some(row => row.id === lastLoaded.current);
          if (reassigned || gap) {
            oldestLoaded.current = false;
            setRows(page.messages);
          } else {
            setRows(previous => mergeMessages(previous, page.messages));
          }
          if (reassigned) setDraft("");
          currentPeer.current = page.peerId;
          lastLoaded.current = page.messages[page.messages.length - 1]?.id ?? "";
          setViewer(page.viewerId);
          if (!oldestLoaded.current) setMore(page.hasMore);
          setActive(page.active);
          setClosed(!page.active);
          setLoading(false);
          setConnection("");
          if (!page.active) return;
          const latest = page.messages[page.messages.length - 1]?.id ?? "";
          await apiRequest(path + "/updates?last=" + encodeURIComponent(latest), { signal: abort.signal });
        } catch (error) {
          if (abort.signal.aborted) return;
          setActive(false);
          setLoading(false);
          if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
            setRows([]); setMore(false); setConnection("Conversation unavailable."); return;
          }
          setConnection("Connection interrupted. Reconnecting…");
          retry = setTimeout(() => void load(), 2000);
          return;
        }
      }
    };
    void load();
    return () => { abort.abort(); clearTimeout(retry); };
  }, [path, terminal]);
  const newest = rows[rows.length - 1]?.id;
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [newest]);
  useEffect(() => {
    if (!visible) return;
    const ids = rows.filter(row => !row.readAt && row.recipientId === viewer).slice(-50).map(row => row.id);
    if (!ids.length) return;
    const abort = new AbortController();
    void apiRequest(path + "/read", { method: "POST", signal: abort.signal, body: JSON.stringify({ ids }) }).then(() => {
      if (!abort.signal.aborted) setRows(previous => previous.map(row => ids.includes(row.id) ? { ...row, readAt: new Date().toISOString() } : row));
    }).catch(() => {});
    return () => abort.abort();
  }, [path, rows, viewer, visible]);
  async function older() {
    setOlderBusy(true);
    try {
      const page = await apiRequest<Page>(path + "?before=" + encodeURIComponent(rows[0].id));
      if (currentPeer.current !== page.peerId) return;
      oldestLoaded.current = true;
      setRows(previous => mergeMessages(previous, page.messages)); setMore(page.hasMore); setFailure("");
    } catch (error) { setFailure((error as Error).message); }
    finally { setOlderBusy(false); }
  }
  return <div className="chat-box">
    {more && <button type="button" className="chip-button" disabled={olderBusy} onClick={() => void older()}>Earlier messages</button>}
    <div className="chat-messages" role="log" aria-label="Conversation" ref={log}>
      {rows.map(row => <p key={row.id}><strong>{row.sender.name}</strong> <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "short", timeStyle: "short" })}</time><span className="chat-text">{row.content}</span></p>)}
      {!rows.length && !connection && <p>{loading ? "Loading conversation…" : "No messages yet."}</p>}
    </div>
    {connection && <p role="status">{connection}</p>}
    {failure && <p role="alert">{failure}</p>}
    {!terminal && active && <form className="chat-compose" onSubmit={async event => {
      event.preventDefault();
      if (sending || !draft.trim()) return;
      setSending(true);
      try { await apiRequest(path, { method: "POST", body: JSON.stringify({ content: draft.trim() }) }); setDraft(""); setFailure(""); }
      catch (error) { setFailure((error as Error).message); if (error instanceof ApiError && [403, 404, 409].includes(error.status)) setActive(false); }
      finally { setSending(false); }
    }}><input required maxLength={500} disabled={sending} aria-label="Message" value={draft} placeholder="Write a message…" onChange={event => setDraft(event.target.value)} /><button disabled={sending || !draft.trim()} className="secondary-button" aria-label="Send message"><Send size={14} /></button></form>}
    {(terminal || closed) && <small>This transaction is closed.</small>}
  </div>;
}
