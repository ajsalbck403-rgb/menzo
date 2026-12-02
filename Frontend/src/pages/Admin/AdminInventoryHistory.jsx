import { useCallback, useEffect, useState } from "react";
import AdminLayout from "../../layouts/AdminLayout";
import { adminApi } from "../../services/adminApi";
import useAdmin from "../../hooks/useAdmin";
import "./AdminUI.css";
import "./AdminInventory.css";

const ACTIONS = [
  ["", "All actions"], ["sale", "Sales"], ["order", "Order stock (legacy)"],
  ["restock", "Stock additions"], ["return", "Returns"], ["damage", "Damaged"],
  ["admin", "Manual adjustments"], ["cancel", "Cancellations"],
];
const label = (type) => ({ sale: "Sale", order: "Sale", restock: "Stock added", return: "Return", damage: "Damaged", admin: "Manual adjustment", cancel: "Cancellation" }[type] || type);
const quantity = (value) => value == null ? "—" : Number(value).toLocaleString("en-IN");

export default function AdminInventoryHistory() {
  const { admin, error } = useAdmin();
  const [filters, setFilters] = useState({ search: "", action: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pages: 0, total: 0 });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    try {
      const result = await adminApi(`/orders/admin/inventory/history?${params.toString()}`);
      setData(result);
      setMessage("");
    } catch (e) { setMessage(e.message); }
    finally { setLoading(false); }
  }, [filters, page]);

  useEffect(() => { if (admin) load(); }, [admin, load]);
  const updateFilter = (key, value) => { setPage(1); setFilters((current) => ({ ...current, [key]: value })); };

  if (error) return <main>{error}</main>;
  if (!admin) return null;

  return <AdminLayout admin={admin}>
    <section className="adm-page adm-inventory-history">
      <header className="adm-page__head"><div><h1>Inventory History</h1><p>Every recorded stock change, newest first.</p></div></header>
      {message && <p className="adm-inventory__notice" role="alert">{message}</p>}
      <div className="adm-inventory-history__filters">
        <label>Search<input value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Product, SKU, order, admin…" /></label>
        <label>Action<select value={filters.action} onChange={(event) => updateFilter("action", event.target.value)}>{ACTIONS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
        <label>From<input type="date" value={filters.from} onChange={(event) => updateFilter("from", event.target.value)} /></label>
        <label>To<input type="date" value={filters.to} onChange={(event) => updateFilter("to", event.target.value)} /></label>
      </div>
      <p className="adm-inventory-history__count">{loading ? "Loading…" : `${data.total} stock changes`}</p>
      <div className="adm-table-wrap">
        <table className="adm-table adm-inventory-history__table">
          <thead><tr><th>Date</th><th>Product</th><th>SKU</th><th>Variant / size</th><th>Action</th><th>Previous</th><th>Change</th><th>Updated</th><th>Responsible</th><th>Reference / note</th></tr></thead>
          <tbody>
            {loading && !data.items.length ? <tr><td className="adm-table__msg" colSpan="10">Loading stock history…</td></tr>
              : !data.items.length ? <tr><td className="adm-table__msg" colSpan="10">No stock changes match these filters.</td></tr>
                : data.items.map((item) => <tr key={item._id}>
                  <td>{new Date(item.createdAt).toLocaleString()}</td>
                  <td>{item.product?.name || "Deleted product"}</td>
                  <td>{item.product?.sku || (item.product?._id ? `MZ-${item.product._id.toUpperCase()}` : "—")}</td>
                  <td>{item.variantId || "—"}</td>
                  <td><span className={`adm-inventory__status adm-inventory__status--${item.type === "damage" ? "out" : ["sale", "order"].includes(item.type) ? "low" : "ok"}`}>{label(item.type)}</span></td>
                  <td>{quantity(item.previousQuantity)}</td>
                  <td className={item.quantity > 0 ? "adm-inventory-history__positive" : "adm-inventory-history__negative"}>{item.quantity > 0 ? "+" : ""}{quantity(item.quantity)}</td>
                  <td>{quantity(item.updatedQuantity)}</td>
                  <td>{item.actor?.name || item.actor?.user?.name || "System"}{item.actor?.email ? <small className="adm-inventory-history__email">{item.actor.email}</small> : null}</td>
                  <td>{item.order?.orderId || item.note || "—"}</td>
                </tr>)}
          </tbody>
        </table>
      </div>
      <nav className="adm-inventory-history__pages" aria-label="Inventory history pages">
        <button type="button" className="adm-btn adm-btn--small" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button>
        <span>Page {page} of {Math.max(1, data.pages)}</span>
        <button type="button" className="adm-btn adm-btn--small" disabled={page >= data.pages || loading} onClick={() => setPage((current) => current + 1)}>Next</button>
      </nav>
    </section>
  </AdminLayout>;
}
