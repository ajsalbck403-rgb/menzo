import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { adminApi } from "../../services/adminApi";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { rupees } from "../../utils/shopUtils";
import "./AdminUI.css";
import "./AdminOrders.css";

const STATUSES = ["Pending", "Confirmed", "Shipped", "Out for Delivery", "Delivered", "Cancelled"];
const getReturnItems = (order) => order.returnRequest?.items?.length ? order.returnRequest.items : order.items;
const getReturnSubtotal = (order) => getReturnItems(order).reduce((sum, item) => sum + Number(item.lineTotal ?? Number(item.unitPrice || 0) * Number(item.quantity || 0)), 0);
const getReturnWalletCredit = (order) => {
  const subtotal = getReturnSubtotal(order);
  const discountShare = Number(order.subtotal) > 0 ? Number(order.discount || 0) * subtotal / Number(order.subtotal) : 0;
  return Math.max(0, Math.round((subtotal - discountShare) * 100) / 100);
};

export default function AdminOrderDetail() {
  const { id } = useParams();
  const { admin, error } = useAdmin();
  const [order, setOrder] = useState(null);
  const [status, setStatus] = useState("");
  const [tracking, setTracking] = useState({ courier: "", number: "", url: "" });
  const [returnPickup, setReturnPickup] = useState({ courier: "", number: "", url: "" });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => adminApi(`/orders/admin/orders/${id}`)
    .then(({ order: current }) => {
      setOrder(current);
      setStatus(current.status);
      setTracking(current.tracking || { courier: "", number: "", url: "" });
      setReturnPickup(current.returnRequest?.tracking || { courier: "", number: "", url: "" });
    })
    .catch((err) => setNotice(err.message));

  useEffect(() => { if (admin) load(); }, [admin, id]);
  useEffect(() => {
    if (order && window.location.hash === "#return-request") {
      document.getElementById("return-request")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [order]);

  const saveStatus = async () => {
    setBusy(true);
    try {
      await adminApi(`/orders/admin/${id}/status`, { method: "PATCH", body: { status } });
      setNotice("Order status updated.");
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };

  const saveTracking = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi(`/orders/admin/${id}/tracking`, { method: "PATCH", body: tracking });
      setNotice("Tracking details saved.");
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };

  const scheduleReturnPickup = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi(`/orders/admin/${id}/return/pickup`, { method: "PATCH", body: returnPickup });
      setNotice("Return courier pickup scheduled. The customer has been notified.");
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };

  const markReturnPickedUp = async () => {
    setBusy(true);
    try {
      await adminApi(`/orders/admin/${id}/return/picked-up`, { method: "PATCH" });
      setNotice("Return parcel marked as picked up.");
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };

  const completeReturn = async () => {
    setBusy(true);
    try {
      await adminApi(`/orders/admin/${id}/return/complete`, { method: "POST" });
      setNotice("Return completed, wallet credited, and stock restored.");
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };

  const issueRefund = async () => {
    setBusy(true);
    try {
      const { walletCredit } = await adminApi(`/orders/admin/${id}/refund`, { method: "POST" });
      setNotice(`${rupees(walletCredit.amount)} credited to the customer's wallet.`);
      await load();
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  };

  if (error) return <main>{error}</main>;
  if (!admin || !order) return <main className="adm-state">{notice || "Loading order…"}</main>;

  const returnStatus = order.returnRequest?.status || "none";
  const returnPanel = returnStatus !== "none" && (
    <section className="adm-card adm-return-management" id="return-request">
      <div className="adm-return-management__head">
        <div>
          <p className="adm-cell-sub">RETURN REQUEST · {returnStatus.replaceAll("_", " ")}</p>
          <h2>Return update</h2>
        </div>
        <span className="adm-pill adm-pill--warn">{returnStatus.replaceAll("_", " ")}</span>
      </div>
      <p className="adm-return-reason">
        <strong>Customer reason</strong>
        <span>{order.returnRequest.reason || "No reason provided."}</span>
      </p>
      <div className="adm-return-items"><strong>Products requested for return</strong><ul>{getReturnItems(order).map((item, index) => <li key={`${item.product}-${item.variantId || index}`}>{item.name}{(item.size || item.color) ? ` · ${[item.size && `Size ${item.size}`, item.color && `Color ${item.color}`].filter(Boolean).join(" · ")}` : ""} · Qty {item.quantity} · {rupees(item.lineTotal ?? Number(item.unitPrice || 0) * Number(item.quantity || 0))}</li>)}</ul><p><strong>Expected wallet credit</strong><span>{rupees(getReturnWalletCredit(order))}</span></p></div>
      {["accepted", "pickup_scheduled"].includes(returnStatus) && (
        <form className="adm-tracking" onSubmit={scheduleReturnPickup}>
          <h3>Courier pickup</h3>
          <p className="adm-cell-sub">Add the courier team and pickup tracking details so the customer can follow the return.</p>
          <div className="adm-tracking__row">
            <label>Courier team<input required value={returnPickup.courier} onChange={(e) => setReturnPickup((v) => ({ ...v, courier: e.target.value }))} placeholder="Courier name" /></label>
            <label>Pickup tracking number<input value={returnPickup.number} onChange={(e) => setReturnPickup((v) => ({ ...v, number: e.target.value }))} placeholder="Tracking ID" /></label>
          </div>
          <label>Pickup tracking link<input type="url" value={returnPickup.url} onChange={(e) => setReturnPickup((v) => ({ ...v, url: e.target.value }))} placeholder="https://" /></label>
          <div className="adm-return-actions">
            <button type="submit" className="adm-btn adm-btn--solid" disabled={busy}>
              {returnStatus === "accepted" ? "Schedule courier pickup" : "Update pickup details"}
            </button>
            {returnStatus === "pickup_scheduled" && <button type="button" className="adm-btn" onClick={markReturnPickedUp} disabled={busy}>Mark parcel picked up</button>}
          </div>
        </form>
      )}
      {returnStatus === "picked_up" && <button className="adm-btn adm-btn--solid" onClick={completeReturn} disabled={busy}>Complete return and restock</button>}
      {order.returnRequest.tracking?.url && <p className="adm-return-link"><a href={order.returnRequest.tracking.url} target="_blank" rel="noreferrer">Open pickup tracking link</a></p>}
      {returnStatus === "rejected" && <p>This return request was rejected.</p>}
      {returnStatus === "completed" && <p>Return received and completed. {rupees(order.returnRequest.walletCreditedAmount || Math.max(0, order.subtotal - (order.discount || 0)))} was credited to the customer wallet, and returned items are back in stock.</p>}
    </section>
  );

  return (
    <AdminLayout admin={admin}>
      <main className="adm-order-detail">
        <Link to="/admin/orders" className="adm-back">← Back to orders</Link>
        <header className="adm-head">
          <div><h1>Order {order.orderId}</h1><p>Placed {new Date(order.createdAt).toLocaleString("en-IN")}</p></div>
          <span className="adm-pill adm-pill--warn">{order.status}</span>
        </header>
        {notice && <p className="adm-notice" role="status">{notice}</p>}
        {returnPanel}

        <div className="adm-order-grid">
          <div className="adm-order-main">
            <section className="adm-card">
              <h2>Items</h2>
              <div className="adm-table-wrap"><table className="adm-table">
                <thead><tr><th>Product</th><th>Qty</th><th>Price</th></tr></thead>
                <tbody>{order.items.map((item, index) => <tr key={`${item.product}-${item.variantId || item.size || ""}-${index}`}><td><strong>{item.name}</strong>{(item.size || item.color) && <small className="adm-cell-sub">{[item.size && `Size ${item.size}`, item.color && `Color ${item.color}`].filter(Boolean).join(" · ")}</small>}</td><td>{item.quantity}</td><td>{rupees(item.lineTotal)}</td></tr>)}</tbody>
              </table></div>
              {returnStatus === "none" && <dl className="adm-order-totals">
                <div><dt>Subtotal</dt><dd>{rupees(order.subtotal)}</dd></div>
                {order.discount > 0 && <div><dt>Coupon {order.couponCode}</dt><dd>−{rupees(order.discount)}</dd></div>}
                <div><dt>Shipping</dt><dd>{order.shipping ? rupees(order.shipping) : "Free"}</dd></div>
                <div className="is-total"><dt>Total</dt><dd>{rupees(order.total)}</dd></div>
              </dl>}
            </section>

            {returnStatus === "none" && <form className="adm-card adm-tracking" onSubmit={saveTracking}>
              <h2>Tracking details</h2>
              <div className="adm-tracking__row">
                <label>Courier<input value={tracking.courier} onChange={(e) => setTracking((v) => ({ ...v, courier: e.target.value }))} placeholder="Courier name" /></label>
                <label>Tracking number<input value={tracking.number} onChange={(e) => setTracking((v) => ({ ...v, number: e.target.value }))} placeholder="Tracking ID" /></label>
              </div>
              <label>Tracking link (optional)<input type="url" value={tracking.url} onChange={(e) => setTracking((v) => ({ ...v, url: e.target.value }))} placeholder="https://" /></label>
              <button className="adm-btn adm-btn--solid" disabled={busy}>Save tracking</button>
            </form>}
          </div>

          <aside className="adm-order-side">
            <section className="adm-card">
              <h2>Update status</h2>
              <label>Order status<select value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((item) => <option key={item}>{item}</option>)}</select></label>
              <button className="adm-btn adm-btn--solid" onClick={saveStatus} disabled={busy || status === order.status}>Update status</button>
              <p className="adm-cell-sub">Only permitted transitions are accepted.</p>
            </section>
            <section className="adm-card">
              <h2>Payment</h2>
              <p><span>Status</span><strong>{order.paymentStatus === "wallet_refunded" && (returnStatus === "completed" || order.status === "Cancelled") ? "Credited to customer wallet" : order.paymentStatus === "wallet_refunded" ? "Paid · return in progress" : order.paymentStatus}</strong></p>
              <p><span>Method</span><strong>{order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentMethod === "wallet" ? "MENZO Wallet" : "Razorpay"}</strong></p>
              <p><span>Amount</span><strong>{rupees(order.total)}</strong></p>
              {order.paymentStatus === "refund_pending" && order.status === "Cancelled" && order.paymentMethod === "razorpay" && <button className="adm-btn adm-btn--solid" onClick={issueRefund} disabled={busy}>Credit refund to wallet</button>}
              {order.refunds?.map((refund) => <p key={refund.providerRefundId}><span>Refund · {refund.providerRefundId}</span><strong>{refund.status}</strong></p>)}
            </section>
            <section className="adm-card">
              <h2>Customer</h2>
              <strong>{order.customer?.name}</strong>
              <p>{order.customer?.email}</p>
              <p>{order.user?.phone}</p>
              <small>DELIVERY ADDRESS</small>
              <p>{order.address.fullName}<br />{order.address.line1}<br />{order.address.city}, {order.address.state} {order.address.pincode}</p>
            </section>
          </aside>
        </div>
      </main>
    </AdminLayout>
  );
}
