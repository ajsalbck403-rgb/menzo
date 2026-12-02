import { useEffect, useState } from "react";
import { adminApi } from "../../services/adminApi";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import "./AdminUI.css";
import "./AdminOrders.css";

const PAGE_SIZE = 20;

export default function AdminReviews() {
  const { admin, error } = useAdmin();
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [status, setStatus] = useState("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = () => {
    setLoading(true);
    adminApi(`/reviews/list?status=${encodeURIComponent(status)}&search=${encodeURIComponent(search)}&page=${page}&limit=${PAGE_SIZE}`)
      .then(setData).catch((err) => setNotice(err.message)).finally(() => setLoading(false));
  };
  useEffect(() => { if (admin) load(); }, [admin, status, search, page]);

  const update = async (id, nextStatus) => {
    setBusyId(id); setNotice("");
    try {
      await adminApi(`/reviews/${id}`, { method: "PATCH", body: { status: nextStatus } });
      setNotice(`Review ${nextStatus}.`);
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusyId(""); }
  };

  if (error) return <main className="adm-state"><p>{error}</p></main>;
  if (!admin) return <main className="adm-state">Loading…</main>;

  return <AdminLayout admin={admin}>
    <header className="adm-head"><div><h1>Reviews</h1><p>{data.total} {status} reviews</p></div></header>
    <div className="adm-filters">
      <label className="adm-search"><span className="sr-only">Search reviews</span><input placeholder="Search product, customer or review" value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }}/></label>
      <select className="adm-select" aria-label="Filter reviews" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
        <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All reviews</option>
      </select>
    </div>
    {notice && <p className="adm-notice" role="status">{notice}</p>}
    <section className="adm-card"><div className="adm-table-wrap"><table className="adm-table">
      <thead><tr><th>Product</th><th>Customer</th><th>Rating</th><th>Review</th><th>Date</th><th>Actions</th></tr></thead>
      <tbody>{loading ? <tr><td colSpan={6} className="adm-table__msg">Loading reviews…</td></tr> : data.items.length ? data.items.map((review) => <tr key={review._id}>
        <td><strong>{review.productName}</strong></td><td>{review.customerName}<small className="adm-cell-sub">{review.customerEmail}</small></td><td>{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</td><td>{review.comment}</td><td>{new Date(review.createdAt).toLocaleDateString("en-IN")}</td>
        <td><div className="adm-row-actions">{review.status !== "approved" && <button className="adm-btn adm-btn--small adm-btn--solid" disabled={busyId===review._id} onClick={() => update(review._id,"approved")}>Approve</button>}{review.status !== "rejected" && <button className="adm-btn adm-btn--small adm-btn--danger" disabled={busyId===review._id} onClick={() => update(review._id,"rejected")}>Reject</button>}</div></td>
      </tr>) : <tr><td colSpan={6} className="adm-table__msg">No reviews in this view.</td></tr>}</tbody>
    </table></div>
      {data.pages > 1 && <div className="adm-pager"><p className="adm-pager__info">Page {page} of {data.pages}</p><div className="adm-pager__btns"><button className="adm-btn adm-btn--small" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><button className="adm-btn adm-btn--small" disabled={page>=data.pages} onClick={()=>setPage(page+1)}>Next</button></div></div>}
    </section>
  </AdminLayout>;
}
