import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { api } from "../../services/api";
import useUser from "../../hooks/useUser";
import { Header, Footer } from "../../components/SiteChrome";
import { imageUrl, rupees } from "../../utils/shopUtils";
import "../Shop/Shop.css";
import "../Shop/Cart.css";
import "./OrderPages.css";

const STATUSES = ["Pending", "Confirmed", "Shipped", "Out for Delivery", "Delivered"];
const RETURN_STATUS_LABELS = {
  requested: "Return requested",
  accepted: "Return approved",
  pickup_scheduled: "Return pickup scheduled",
  picked_up: "Return picked up",
  rejected: "Return request rejected",
  completed: "Return received and completed",
};
const ACTIVE_RETURN_STATUSES = ["requested", "accepted", "pickup_scheduled", "picked_up"];
const displayedStatus = (order) => {
  if (order.paymentMethod === "razorpay" && ["pending", "failed"].includes(order.paymentStatus)) {
    return order.paymentStatus === "failed" ? "Payment failed" : "Payment pending";
  }
  return RETURN_STATUS_LABELS[order.returnRequest?.status] || order.status;
};

export function Orders() {
  const { user, error } = useUser(); const [orders, setOrders] = useState([]); const [q, setQ] = useState(""); const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [params] = useSearchParams(); const [msg, setMsg] = useState(""); const [retryingId, setRetryingId] = useState("");
  const returnsView = params.get("view") === "returns";
  const load = () => api(`/api/orders?q=${encodeURIComponent(q)}&page=${page}${returnsView ? "&returns=1" : ""}`).then((d) => { setOrders(d.orders); setPages(Math.max(1, d.pages)); }).catch(() => {});
  useEffect(() => { if (user) load(); }, [user, q, page, returnsView]);
  const retryPayment = async (orderId) => {
    setRetryingId(orderId); setMsg("");
    try {
      const d = await api(`/api/orders/${orderId}/retry-payment`, { method: "POST" });
      const loaded = await new Promise((resolve) => {
        if (window.Razorpay) return resolve(true);
        const script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true); script.onerror = () => resolve(false); document.body.appendChild(script);
      });
      if (!loaded) throw new Error("Could not load Razorpay. Try again.");
      const checkout = new window.Razorpay({ key: d.key, amount: d.razorpayOrder.amount, currency: "INR", name: "MENZO", order_id: d.razorpayOrder.id,
        handler: async (response) => { try { await api(`/api/orders/${orderId}/verify-payment`, { method: "POST", body: response }); await load(); setMsg("Payment successful."); } catch (e) { setMsg(e.message); } finally { setRetryingId(""); } },
        modal: { ondismiss: () => { setRetryingId(""); setMsg("Payment was not completed. You can retry from this order."); } },
      });
      checkout.on("payment.failed", async (response) => { await api(`/api/orders/${orderId}/payment-failure`, { method: "POST", body: response }).catch(() => {}); await load(); setMsg(response.error?.description || "Payment failed. You can retry again."); setRetryingId(""); });
      checkout.open();
    } catch (e) { setMsg(e.message); setRetryingId(""); }
  };
  if (error) return <main className="acc-state"><p>{error}</p></main>;
  return <div className="acc"><Header user={user}/><main className="shop"><div className="shop-wrap shop-wrap--wide">
    <div className="shop-head orders-heading"><div><h1>{returnsView ? "Returns & exchange" : "My orders"}</h1><p>{orders.length} {returnsView ? "returns" : "orders"} shown</p></div><label className="orders-search"><span className="sr-only">Search orders</span><input value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} placeholder="Search order number or status"/></label></div>
    {msg && <p role="status" className="shop-notice">{msg}</p>}
    {orders.length ? <div className="orders-list">{orders.map((order) => <article className="orders-card" key={order._id}>
      <header className="orders-card__head"><div><small>ORDER</small><strong>#{order.orderId}</strong></div><div><small>PLACED</small><strong>{new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</strong></div><div><small>TOTAL</small><strong>{rupees(order.total)}</strong></div><span className={`order-status order-status--${displayedStatus(order).toLowerCase().replaceAll(" ", "-")}`}>{displayedStatus(order)}</span></header>
      <div className="orders-card__body"><div className="orders-card__items">{order.items.slice(0, 3).map((item, i) => <div className="orders-card__item" key={`${item.product}-${item.size || ""}-${i}`}><img src={imageUrl(item.image)} alt=""/><span><strong>{item.name}</strong><small>{item.size ? `Size ${item.size} · ` : ""}Qty {item.quantity}</small></span></div>)}</div><div className="orders-card__actions">{order.paymentMethod === "razorpay" && order.paymentStatus !== "paid" && order.paymentStatus !== "refund_pending" && order.status !== "Cancelled" && <button type="button" className="shop-btn shop-btn--solid" disabled={retryingId === order._id} onClick={() => retryPayment(order._id)}>{retryingId === order._id ? "Opening payment…" : "Retry payment"}</button>}<Link className="shop-btn" to={`/orders/${order._id}`}>View details</Link><Link className="shop-btn" to={`/orders/${order._id}`}>Track order</Link>{["none","rejected","completed"].includes(order.returnRequest?.status||"none")&&order.tracking?.url&&<a className="shop-btn" href={order.tracking.url} target="_blank" rel="noreferrer">Track parcel</a>}{ACTIVE_RETURN_STATUSES.includes(order.returnRequest?.status)&&order.returnRequest?.tracking?.url&&<a className="shop-btn" href={order.returnRequest.tracking.url} target="_blank" rel="noreferrer">Track return pickup</a>}</div></div>
    </article>)}</div> : <div className="shop-empty"><p>No orders found.</p><Link className="shop-btn shop-btn--solid" to="/shop">Continue shopping</Link></div>}
    {pages > 1 && <nav className="shop-pager" aria-label="Orders pages"><button className="shop-btn" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {pages}</span><button className="shop-btn" disabled={page>=pages} onClick={()=>setPage(page+1)}>Next</button></nav>}
  </div></main><Footer/></div>;
}

function downloadInvoice(id, orderId, setMsg) {
  const base = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : window.location.origin);
  fetch(`${base}/api/orders/${id}/invoice`, { credentials: "include" }).then(async (res) => { if (!res.ok) throw new Error("Could not download invoice."); const blob = await res.blob(); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `MENZO-${orderId}-invoice.pdf`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }).catch((e) => setMsg(e.message));
}

export function OrderDetail() {
  const { id } = useParams(); const [params] = useSearchParams(); const { user } = useUser(); const [order, setOrder] = useState(null); const [reason, setReason] = useState(""); const [msg, setMsg] = useState(params.get("message") || "");
  const load = () => api(`/api/orders/${id}`).then((d) => setOrder(d.order)).catch((e) => setMsg(e.message));
  useEffect(() => { if (user) load(); }, [user, id]);
  const action = async (path, body) => { try { await api(`/api/orders/${id}/${path}`, { method: "POST", body }); await load(); setMsg("Request received."); } catch (e) { setMsg(e.message); } };
  const retry = async () => {
    try {
      const d = await api(`/api/orders/${id}/retry-payment`, { method: "POST" });
      const script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => { const razorpay = new window.Razorpay({ key: d.key, amount: d.razorpayOrder.amount, currency: "INR", name: "MENZO", order_id: d.razorpayOrder.id, handler: async (r) => { try { await api(`/api/orders/${id}/verify-payment`, { method: "POST", body: r }); await load(); setMsg("Payment successful."); } catch (e) { setMsg(e.message); } } }); razorpay.on("payment.failed", async (response) => { await api(`/api/orders/${id}/payment-failure`, { method: "POST", body: response }).catch(() => {}); await load(); setMsg(response.error?.description || "Payment failed. Please retry."); }); razorpay.open(); };
      script.onerror = () => setMsg("Could not load Razorpay. Try again."); document.body.appendChild(script);
    } catch (e) { setMsg(e.message); }
  };
  if (!order) return <main className="acc-state"><p>{msg || "Loading order…"}</p></main>;
  const successful = params.get("result") === "success";
  const unpaidCheckout = params.get("result") === "failure" && order.paymentMethod === "razorpay" && ["pending", "failed"].includes(order.paymentStatus) && order.status !== "Cancelled";
  if (unpaidCheckout) return <div className="acc"><Header user={user}/><main className="shop"><div className="shop-wrap shop-wrap--wide">
    <section className="order-success"><h1>Payment not completed</h1><p>{msg || "Your payment was cancelled or could not be completed. No order has been placed yet."}</p><p>You can retry payment for the same checkout. A new order will not be created.</p><div className="order-success__meta"><div><small>PAYMENT</small><strong>Razorpay · {order.paymentStatus}</strong></div><div><small>AMOUNT</small><strong>{rupees(order.total)}</strong></div></div><div className="order-success__actions"><button className="shop-btn shop-btn--solid" onClick={retry}>Retry payment</button><Link className="shop-btn" to="/shop">Continue shopping</Link></div></section>
  </div></main><Footer/></div>;
  return <div className="acc"><Header user={user}/><main className="shop"><div className="shop-wrap shop-wrap--wide">
    <nav className="shop-crumbs"><Link to="/orders">My orders</Link><span>/</span><strong>Order #{order.orderId}</strong></nav>
    {successful ? <section className="order-success"><span className="order-success__check">✓</span><h1>Thank you, {user?.name?.split(" ")[0] || "there"}!</h1><p>Your order has been placed. Order updates will be sent to {user?.email}.</p><div className="order-success__meta"><div><small>ORDER NUMBER</small><strong>#{order.orderId}</strong></div><div><small>PAYMENT</small><strong>{order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentMethod === "wallet" ? "MENZO Wallet" : order.paymentStatus === "paid" ? "Paid online" : "Payment pending"}</strong></div><div><small>ESTIMATED DELIVERY</small><strong>3–5 working days</strong></div><div><small>TOTAL</small><strong>{rupees(order.total)}</strong></div></div><StatusTimeline status={order.status}/><div className="order-success__actions"><Link className="shop-btn shop-btn--solid" to={`/orders/${order._id}`}>Track order</Link><Link className="shop-btn" to="/shop">Continue shopping</Link></div></section> : <>
      <div className="order-detail-heading"><h1>{params.get("result")==="failure"?"Payment not completed":`Order #${order.orderId}`}</h1><p>Placed {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} · {order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentMethod === "wallet" ? "MENZO Wallet" : "Online payment"}</p></div>
      {msg && <p role="status" className="shop-notice">{msg}</p>}
      <div className="order-detail-grid"><div className="order-detail-main">
        <section className="order-panel"><div className="order-panel__title"><h2>{ACTIVE_RETURN_STATUSES.includes(order.returnRequest?.status)?"Return tracking":"Order tracking"}</h2><span className="order-status">{displayedStatus(order)}</span></div>{ACTIVE_RETURN_STATUSES.includes(order.returnRequest?.status)?<ReturnTimeline returnRequest={order.returnRequest}/>:<StatusTimeline status={order.status}/>}{order.returnRequest?.status==="rejected"&&<p className="timeline-cancelled">The return request was not approved. Your order remains delivered.</p>}{["none","rejected","completed"].includes(order.returnRequest?.status||"none")&&order.tracking&&(order.tracking.courier||order.tracking.number||order.tracking.url)&&<div className="order-tracking-details"><strong>Parcel tracking</strong>{order.tracking.courier&&<span>Courier: {order.tracking.courier}</span>}{order.tracking.number&&<span>Tracking ID: {order.tracking.number}</span>}{order.tracking.url&&<a className="shop-btn shop-btn--solid" href={order.tracking.url} target="_blank" rel="noreferrer">Track parcel</a>}</div>}</section>
        <section className="order-panel"><h2>Items</h2>{order.items.map((item, i) => <article className="order-item" key={`${item.product}-${item.variantId || item.size || ""}-${i}`}><img src={imageUrl(item.image)} alt=""/><span><strong>{item.name}</strong><small>{[item.size && `Size ${item.size}`, item.color && `Color ${item.color}`].filter(Boolean).join(" · ")}{(item.size || item.color) ? " · " : ""}Qty {item.quantity}</small></span><b>{rupees(item.lineTotal)}</b></article>)}</section>
      </div><aside className="order-detail-side">
        <section className="order-panel"><h2>Summary</h2><dl><div><dt>Subtotal</dt><dd>{rupees(order.subtotal)}</dd></div>{order.discount>0&&<div><dt>Discount ({order.couponCode})</dt><dd className="cart-coupon__saving">−{rupees(order.discount)}</dd></div>}<div><dt>Shipping</dt><dd>{order.shipping?rupees(order.shipping):"Free"}</dd></div><div className="cart-summary__total"><dt>Total</dt><dd>{rupees(order.total)}</dd></div></dl></section>
        <section className="order-panel order-address"><small>SHIPPING ADDRESS</small><strong>{order.address.fullName}</strong><span>{order.address.line1}{order.address.line2?`, ${order.address.line2}`:""}</span><span>{order.address.city}, {order.address.state} {order.address.pincode}</span><span>{order.address.phone}</span></section>
        <section className="order-panel order-payment"><small>PAYMENT</small><strong>{order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentMethod === "wallet" ? "MENZO Wallet" : "Razorpay"}</strong><span>Payment status: {order.paymentStatus === "wallet_refunded" && (order.returnRequest.status === "completed" || order.status === "Cancelled") ? "Refunded to MENZO wallet" : order.paymentStatus === "wallet_refunded" ? "Paid · return in progress" : order.paymentStatus}</span>{order.paymentStatus === "refund_pending"&&<span>Refund processing</span>}</section>
        {order.paymentMethod === "razorpay" && order.paymentStatus !== "paid" && order.status !== "Cancelled" && <button className="shop-btn shop-btn--solid shop-btn--block" onClick={retry}>Retry payment</button>}
        {["Pending", "Confirmed"].includes(order.status) && <section className="order-action"><label>Cancellation reason (optional)<input value={reason} onChange={(e)=>setReason(e.target.value)} placeholder="Add a reason"/></label><button className="shop-btn order-cancel-btn" onClick={()=>action("cancel",{reason})}>Cancel order</button></section>}
        {order.status === "Delivered" && order.returnRequest.status === "none" && <section className="order-action"><label>Return reason (required)<textarea required value={reason} onChange={(e)=>setReason(e.target.value)} placeholder="Tell us why you want to return"/></label>{order.items.length > 1 ? <><p>Choose whether to return one product or all products in this order.</p><div className="order-return-choices">{order.items.map((item,index)=><div className="order-return-choice" key={`${item.product}-${item.variantId || item.size || ""}-${index}`}><span>{item.name}{item.size ? ` · Size ${item.size}` : ""} · Qty {item.quantity}</span><button className="shop-btn" disabled={!reason.trim()} onClick={()=>action("return",{reason,itemIndexes:[index]})}>Return this product</button></div>)}</div><button className="shop-btn shop-btn--solid shop-btn--block" disabled={!reason.trim()} onClick={()=>action("return",{reason,itemIndexes:order.items.map((_,index)=>index)})}>Return all products</button></> : <button className="shop-btn shop-btn--solid shop-btn--block" disabled={!reason.trim()} onClick={()=>action("return",{reason})}>Request a return</button>}</section>}
        {order.returnRequest.status !== "none" && <section className="order-panel"><small>RETURN REQUEST</small><strong>{displayedStatus(order)}</strong>{(order.returnRequest.items?.length ? order.returnRequest.items : []).map((item,index)=><span key={`${item.product}-${item.variantId || index}`}>{item.name} · Qty {item.quantity}</span>)}{order.returnRequest.reason&&<span>{order.returnRequest.reason}</span>}{order.returnRequest.status === "completed" && <span>{rupees(order.returnRequest.walletCreditedAmount || Math.max(0, order.subtotal - (order.discount || 0)))} credited to your MENZO wallet</span>}</section>}
        <button className="invoice-link" onClick={()=>downloadInvoice(order._id,order.orderId,setMsg)}>Download invoice</button>
      </aside></div>
      <Link className="orders-back" to="/orders">← Back to my orders</Link>
    </>}
  </div></main><Footer/></div>;
}

function StatusTimeline({ status }) {
  if (status === "Cancelled") return <p className="timeline-cancelled">This order was cancelled.</p>;
  const index = Math.max(0, STATUSES.indexOf(status));
  return <ol className="order-timeline">{STATUSES.map((label, i) => <li className={`${i<index?"is-done":""} ${i===index?"is-current":""}`} key={label}><span className="order-timeline__dot">{i<index?"✓":i===index?"•":""}</span><div><strong>{label}</strong>{i===index&&<small>{new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short"})}</small>}</div></li>)}</ol>;
}

function ReturnTimeline({ returnRequest }) {
  const steps = [
    ["requested", "Return requested"],
    ["accepted", "Return approved"],
    ["pickup_scheduled", "Courier pickup scheduled"],
    ["picked_up", "Parcel picked up"],
    ["completed", "Return received and completed"],
  ];
  const current = Math.max(0, steps.findIndex(([key]) => key === returnRequest.status));
  return <>
    <ol className="order-timeline">{steps.map(([key, label], index) => <li className={`${index < current ? "is-done" : ""} ${index === current ? "is-current" : ""}`} key={key}><span className="order-timeline__dot">{index < current ? "✓" : index === current ? "•" : ""}</span><div><strong>{label}</strong></div></li>)}</ol>
    {returnRequest.tracking&&(returnRequest.tracking.courier||returnRequest.tracking.number||returnRequest.tracking.url)&&<div className="order-tracking-details"><strong>Return pickup tracking</strong>{returnRequest.tracking.courier&&<span>Courier: {returnRequest.tracking.courier}</span>}{returnRequest.tracking.number&&<span>Tracking ID: {returnRequest.tracking.number}</span>}{returnRequest.tracking.url&&<a className="shop-btn shop-btn--solid" href={returnRequest.tracking.url} target="_blank" rel="noreferrer">Track return pickup</a>}</div>}
  </>;
}


