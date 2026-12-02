import { useEffect, useState } from "react";
import { adminApi } from "../../services/adminApi";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import "./AdminUI.css";
import "./AdminOrders.css";
import "./AdminCoupons.css";

const blank = { code: "", type: "percent", value: "10", minSubtotal: "0", maxDiscount: "", startsAt: "", expiresAt: "", isActive: true };
const localDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

export default function AdminCoupons() {
  const { admin, error } = useAdmin();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = () => {
    setLoading(true);
    adminApi(`/coupons?search=${encodeURIComponent(search)}&status=${status}`)
      .then((data) => setItems(data.items)).catch((err) => setNotice(err.message)).finally(() => setLoading(false));
  };
  useEffect(() => { if (admin) load(); }, [admin, search, status]);

  const reset = () => { setEditing(""); setForm(blank); };
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      await adminApi(editing ? `/coupons/${editing}` : "/coupons", { method: editing ? "PATCH" : "POST", body: form });
      setNotice(editing ? "Coupon updated." : "Coupon created."); reset(); await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };
  const edit = (coupon) => {
    setEditing(coupon._id);
    setForm({ code: coupon.code, type: coupon.type, value: String(coupon.value), minSubtotal: String(coupon.minSubtotal || 0), maxDiscount: coupon.maxDiscount == null ? "" : String(coupon.maxDiscount), startsAt: localDate(coupon.startsAt), expiresAt: localDate(coupon.expiresAt), isActive: coupon.isActive });
  };
  const remove = async (coupon) => {
    if (!window.confirm(`Delete coupon ${coupon.code}?`)) return;
    try { await adminApi(`/coupons/${coupon._id}`, { method: "DELETE" }); setNotice("Coupon deleted."); await load(); }
    catch (err) { setNotice(err.message); }
  };
  const toggle = async (coupon) => {
    try {
      await adminApi(`/coupons/${coupon._id}`, { method: "PATCH", body: { ...coupon, startsAt: localDate(coupon.startsAt), expiresAt: localDate(coupon.expiresAt), isActive: !coupon.isActive } });
      setNotice(`Coupon ${coupon.isActive ? "deactivated" : "activated"}.`); await load();
    } catch (err) { setNotice(err.message); }
  };

  if (error) return <main className="adm-state"><p>{error}</p></main>;
  if (!admin) return <main className="adm-state">Loading…</main>;

  return <AdminLayout admin={admin}>
    <header className="adm-head"><div><h1>Coupons</h1><p>Create and manage checkout discount codes.</p></div></header>
    {notice && <p className="adm-notice" role="status">{notice}</p>}
    <form className="adm-card adm-form adm-coupon-form" onSubmit={save}>
      <h2>{editing ? "Edit coupon" : "Add coupon"}</h2>
      <div className="adm-coupon-grid">
        <div className="adm-field"><label>Coupon code</label><input required minLength={3} maxLength={30} value={form.code} onChange={(e)=>setForm({...form,code:e.target.value.toUpperCase()})} placeholder="SUMMER10" /></div>
        <div className="adm-field"><label>Discount type</label><select value={form.type} onChange={(e)=>setForm({...form,type:e.target.value})}><option value="percent">Percentage</option><option value="fixed">Fixed amount (₹)</option></select></div>
        <div className="adm-field"><label>{form.type === "percent" ? "Percent off" : "Amount off (₹)"}</label><input required type="number" min="0.01" max={form.type === "percent" ? 100 : undefined} step="0.01" value={form.value} onChange={(e)=>setForm({...form,value:e.target.value})}/></div>
        <div className="adm-field"><label>Minimum subtotal (₹)</label><input type="number" min="0" step="0.01" value={form.minSubtotal} onChange={(e)=>setForm({...form,minSubtotal:e.target.value})}/></div>
        {form.type === "percent" && <div className="adm-field"><label>Maximum discount (₹, optional)</label><input type="number" min="0.01" step="0.01" value={form.maxDiscount} onChange={(e)=>setForm({...form,maxDiscount:e.target.value})}/></div>}
        <div className="adm-field"><label>Starts at (optional)</label><input type="datetime-local" value={form.startsAt} onChange={(e)=>setForm({...form,startsAt:e.target.value})}/></div>
        <div className="adm-field"><label>Expires at (optional)</label><input type="datetime-local" value={form.expiresAt} onChange={(e)=>setForm({...form,expiresAt:e.target.value})}/></div>
        <label className="adm-coupon-active"><input type="checkbox" checked={form.isActive} onChange={(e)=>setForm({...form,isActive:e.target.checked})}/> Active</label>
      </div>
      <div className="adm-row-actions"><button className="adm-btn adm-btn--solid" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Create coupon"}</button>{editing && <button type="button" className="adm-btn" onClick={reset}>Cancel edit</button>}</div>
    </form>

    <div className="adm-filters"><label className="adm-search"><span className="sr-only">Search coupons</span><input placeholder="Search coupon code" value={search} onChange={(e)=>setSearch(e.target.value)}/></label><select className="adm-select" aria-label="Filter coupons" value={status} onChange={(e)=>setStatus(e.target.value)}><option value="">All coupons</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    <section className="adm-card"><div className="adm-table-wrap"><table className="adm-table"><thead><tr><th>Code</th><th>Discount</th><th>Minimum</th><th>Validity</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={6} className="adm-table__msg">Loading coupons…</td></tr> : items.length ? items.map((coupon)=><tr key={coupon._id}><td><strong>{coupon.code}</strong></td><td>{coupon.type === "percent" ? `${coupon.value}%${coupon.maxDiscount ? ` (max ₹${coupon.maxDiscount})` : ""}` : `₹${coupon.value}`}</td><td>₹{coupon.minSubtotal || 0}</td><td>{coupon.expiresAt ? new Date(coupon.expiresAt).toLocaleDateString("en-IN") : "No expiry"}</td><td>{coupon.isActive ? "Active" : "Inactive"}</td><td><div className="adm-row-actions"><button className="adm-btn adm-btn--small" onClick={()=>edit(coupon)}>Edit</button><button className="adm-btn adm-btn--small" onClick={()=>toggle(coupon)}>{coupon.isActive ? "Deactivate" : "Activate"}</button><button className="adm-btn adm-btn--small adm-btn--danger" onClick={()=>remove(coupon)}>Delete</button></div></td></tr>) : <tr><td colSpan={6} className="adm-table__msg">No coupons found.</td></tr>}
    </tbody></table></div></section>
  </AdminLayout>;
}
