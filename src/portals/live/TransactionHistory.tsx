import { useEffect, useState, type FormEvent } from "react";
import { ClipboardList } from "lucide-react";
import { Thumbnail } from "../../components/Media";
import { apiRequest } from "../../lib/apiClient";
import type { Shop } from "../../lib/workspace";
import { EmptyState, Panel, PanelHeader } from "../../components/workspace/Panel";
import { money } from "../../components/DemoKit";
import { statusLabel } from "./OrderDetails";

type Transaction = {
  id: string; status: string; serviceType: string; customerName: string; businessName: string; courierName: string | null;
  total: number; paymentStatus: string; paymentMethod: string; createdAt: string; closedAt: string | null;
  items: { id: string; quantity: number; name: string; unitPrice: number; imageId: string | null }[];
};
type Results = { total: number; pageSize: number; orders: Transaction[] };
const manila = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
const statuses = ["PENDING", "ACCEPTED", "PICKED_UP", "ON_THE_WAY", "DELIVERED", "CANCELLED"];

export function TransactionHistory({ shops }: { shops: Shop[] }) {
  const [period, setPeriod] = useState("range");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<Results | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    setResult(null);
    setError("");
    apiRequest<Results>(`/api/admin/transactions?page=${page}&${query}`, { signal: request.signal })
      .then(data => { if (!request.signal.aborted) setResult(data); })
      .catch(reason => { if (!request.signal.aborted) setError(reason.message); });
    return () => request.abort();
  }, [page, query, refresh]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    for (const [key, value] of values) if (typeof value === "string" && value) params.set(key, value);
    const date = params.get("periodValue");
    if (date) {
      if (period === "year") { params.set("from", date + "-01-01"); params.set("to", date + "-12-31"); }
      if (period === "month") {
        params.set("from", date + "-01");
        const [year, month] = date.split("-").map(Number);
        params.set("to", new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10));
      }
      if (period === "day") { params.set("from", date); params.set("to", date); }
    }
    params.delete("periodValue");
    if ((params.has("from") && params.has("to") && params.get("from")! > params.get("to")!) ||
        (params.has("startTime") && params.has("endTime") && params.get("startTime")! > params.get("endTime")!)) {
      setError("Choose an end date and time at or after the start."); return;
    }
    setQuery(params.toString()); setPage(1); setRefresh(n => n + 1);
  }

  return <Panel><PanelHeader icon={ClipboardList} eyebrow="Administration" title="Transaction history" />
    <form className="transaction-filters" onSubmit={apply}>
      <label>Order ID<input name="orderId" maxLength={100} /></label>
      <label>Business<select name="shopId"><option value="">All businesses</option>{shops.map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}</select></label>
      <label>Status<select name="status"><option value="">All statuses</option>{statuses.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>
      <label>Period<select value={period} onChange={e => setPeriod(e.target.value)}>{["range","year","month","day"].map(value => <option key={value} value={value}>{value === "range" ? "Date range" : statusLabel(value)}</option>)}</select></label>
      {period === "range" ? <><label>From date<input name="from" type="date" /></label><label>Through date<input name="to" type="date" /></label></> :
        <label key={period}>{statusLabel(period)}<input required name="periodValue" type={period === "year" ? "number" : period === "day" ? "date" : "month"} min={period === "year" ? 2000 : undefined} max={period === "year" ? 9999 : undefined} /></label>}
      <label>From time (Manila)<input name="startTime" type="time" /></label>
      <label>Through time (Manila)<input name="endTime" type="time" /></label>
      <label>Order<select name="sort"><option value="desc">Newest first</option><option value="asc">Oldest first</option></select></label>
      <button className="primary-button">Apply filters</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!error && !result && <p role="status">Loading transactions…</p>}
    {result && <><p>{result.total} matching transactions · Manila time</p>
      {!result.total && <EmptyState text="No orders match these filters." />}
      <div className="live-order-grid">{result.orders.map(order => <article className="live-order" key={order.id}>
        <small>{order.id}</small><h3>{order.businessName}</h3>
        <div className="live-badges"><span>{statusLabel(order.status)}</span><span>{order.serviceType}</span></div>
        <p>Customer · {order.customerName}<br />Courier · {order.courierName ?? "Unassigned"}</p>
        <ul className="live-items">{order.items.map(item => <li key={item.id}><Thumbnail id={item.imageId} name={item.name} />{item.quantity} × {item.name}<span>{money(item.quantity * item.unitPrice)}</span></li>)}</ul>
        <p><strong>{money(order.total)}</strong> · {order.paymentMethod} · {statusLabel(order.paymentStatus)}</p>
        <small>Created {manila.format(new Date(order.createdAt))}</small>
        {["DELIVERED","CANCELLED"].includes(order.status) && <small>Closed {order.closedAt ? manila.format(new Date(order.closedAt)) : "· time unavailable"}</small>}
      </article>)}</div>
      <div className="row-actions"><button className="secondary-button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {Math.max(1, Math.ceil(result.total / result.pageSize))}</span>
        <button className="secondary-button" disabled={page * result.pageSize >= result.total} onClick={() => setPage(page + 1)}>Next</button></div></>}
  </Panel>;
}
