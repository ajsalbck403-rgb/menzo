import { useEffect, useState } from "react";
import { Link } from "react-router";
import { adminApi } from "../../services/adminApi";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import "./AdminUI.css";
import "./AdminOrders.css";

const STATUSES = ["Pending", "Confirmed", "Shipped", "Out for Delivery", "Delivered", "Cancelled"];
const returnAmount = (order) => {
  const items = order.returnRequest?.items?.length ? order.returnRequest.items : order.items;
  const subtotal = items.reduce((sum, item) => sum + Number(item.lineTotal ?? Number(item.unitPrice || 0) * Number(item.quantity || 0)), 0);
  const discountShare = Number(order.subtotal) > 0 ? Number(order.discount || 0) * subtotal / Number(order.subtotal) : 0;
  return Math.max(0, Math.round((subtotal - discountShare) * 100) / 100);
};

export default function AdminOrders({ returnsOnly = false }) {
  const { admin, error } = useAdmin();
  const [data, setData] = useState({ orders: [], page: 1, pages: 1, total: 0 });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");

  const load = () => adminApi(`/orders/admin/list?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&returnStatus=${returnsOnly ? "active" : ""}&sort=${sort}&page=${page}`)
    .then(setData)
    .catch((err) => setNotice(err.message));

  useEffect(() => { if (admin) load(); }, [admin, q, status, sort, page, returnsOnly]);

  const update = async (id, path, body) => {
    try {
      await adminApi(`/orders/admin/${id}/${path}`, { method: "PATCH", body });
      setNotice("Return request updated.");
      await load();
    } catch (err) {
      setNotice(err.message);
    }
  };

  if (error) return <main>{error}</main>;
  if (!admin) return null;

  return <AdminLayout admin={admin}>
    <section className="adm-orders-page">
      <header className="adm-head">
        <div>
          <h1>{returnsOnly ? "Returns & exchanges" : "Orders"}</h1>
          <p>{returnsOnly ? `${data.total} active return requests` : `${data.total} orders`}</p>
        </div>
      </header>
      {notice && <p className="adm-notice adm-notice--ok" role="status">{notice}</p>}
      <div className="adm-filters">
        <label className="adm-search">
          <span className="sr-only">Search orders</span>
          <input placeholder="Search by order number or customer" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        </label>
        {!returnsOnly && <select className="adm-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Filter by status">
          <option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>}
        <select className="adm-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort orders">
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
        </select>
      </div>
      <section className="adm-card">
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {data.orders.length ? data.orders.map((o) => <tr key={o._id}>
                <td><strong>{o.orderId}</strong><small className="adm-cell-sub">{new Date(o.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}{returnsOnly && o.returnRequest?.reason ? ` · ${o.returnRequest.reason}` : ""}</small></td>
                <td>{o.customer?.name}<small className="adm-cell-sub">{o.customer?.email}</small></td>
                <td>{(returnsOnly && o.returnRequest?.items?.length ? o.returnRequest.items : o.items).reduce((sum, item) => sum + item.quantity, 0)}<small className="adm-cell-sub">{(returnsOnly && o.returnRequest?.items?.length ? o.returnRequest.items : o.items).map((item) => `${item.name}${item.size ? ` · Size ${item.size}` : ""}`).join(", ")}</small></td>
                <td>₹{(returnsOnly ? returnAmount(o) : o.total).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td>{o.paymentStatus === "wallet_refunded" && (o.returnRequest?.status === "completed" || o.status === "Cancelled") ? "Refunded to wallet" : o.paymentStatus === "wallet_refunded" ? "Paid · return in progress" : o.paymentStatus === "paid" ? (o.paymentMethod === "wallet" ? "Paid · Wallet" : "Paid") : o.paymentStatus === "failed" ? "Payment failed" : o.paymentMethod === "cod" ? "Cash on delivery" : "Payment pending"}</td>
                <td><span className={`adm-pill ${o.status === "Delivered" ? "adm-pill--ok" : o.status === "Cancelled" ? "adm-pill--bad" : o.status === "Pending" ? "adm-pill--warn" : "adm-pill--muted"}`}>
                  {returnsOnly ? (o.returnRequest?.status || "—").replaceAll("_", " ") : o.status}
                </span></td>
                <td className="adm-row-actions">
                  {returnsOnly && o.returnRequest?.status === "requested" ? <>
                    <button className="adm-btn adm-btn--small adm-btn--solid" onClick={() => update(o._id, "return", { decision: "accepted" })}>Accept</button>
                    <button className="adm-btn adm-btn--small adm-btn--danger" onClick={() => update(o._id, "return", { decision: "rejected" })}>Reject</button>
                  </> : <Link className="adm-btn adm-btn--small" to={`/admin/orders/${o._id}${returnsOnly ? "#return-request" : ""}`}>{returnsOnly ? "Manage pickup" : "View"}</Link>}
                </td>
              </tr>) : <tr><td colSpan={7} className="adm-table__msg">{returnsOnly ? "No active return requests." : "No orders match your filters."}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="adm-pager">
          <p className="adm-pager__info">Showing page {data.page} of {Math.max(1, data.pages)} · {data.total} total</p>
          <div className="adm-pager__btns">
            <button className="adm-btn adm-btn--small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <button className="adm-btn adm-btn--small" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      </section>
    </section>
  </AdminLayout>;
}
