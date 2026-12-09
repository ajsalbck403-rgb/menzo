import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Header, Footer } from "../../components/SiteChrome";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";
import { imageUrl, rupees } from "../../utils/shopUtils";
import "./Shop.css";
import "./Cart.css";
import "./Checkout.css";

const loadRazorpay = () => new Promise((resolve) => {
  if (window.Razorpay) return resolve(true);
  const script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js";
  script.onload = () => resolve(true); script.onerror = () => resolve(false); document.body.appendChild(script);
});

export default function CheckoutPage() {
  const { user, error } = useUser(); const navigate = useNavigate();
  const [addresses, setAddresses] = useState([]); const [addressId, setAddressId] = useState("");
  const [cart, setCart] = useState(null); const [quote, setQuote] = useState(null);
  const [wallet, setWallet] = useState({ balance: 0 });
  const [payment, setPayment] = useState("cod"); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const checkoutKeys = useRef({});
  const couponCode = sessionStorage.getItem("couponCode") || "";
  const changePayment = (method) => setPayment(method);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      api("/api/users/addresses"), api("/api/cart"),
      api("/api/users/wallet"),
    ]).then(([addressData, cartData, walletData]) => {
      setAddresses(addressData.addresses); setAddressId(addressData.addresses.find((a) => a.isDefault)?._id || addressData.addresses[0]?._id || "");
      setCart(cartData);
      setWallet(walletData);
    }).catch((e) => setMessage(e.message));
  }, [user, couponCode]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api("/api/orders/quote", { method: "POST", body: { couponCode, paymentMethod: payment } })
      .then((quoteData) => { if (active) setQuote(quoteData); })
      .catch((e) => { if (active) setMessage(e.message); });
    return () => { active = false; };
  }, [user, couponCode, payment]);

  const place = async () => {
    if (!addressId) { setMessage("Add a delivery address before placing your order."); return; }
    setBusy(true); setMessage("");
    try {
      // Keep an idempotency key only for this checkout page visit. A failed
      // payment followed by a new checkout must create a new order and payment.
      const key = checkoutKeys.current[payment] || crypto.randomUUID();
      checkoutKeys.current[payment] = key;
      const data = await api("/api/orders/checkout", { method: "POST", body: { addressId, paymentMethod: payment, idempotencyKey: key, couponCode } });
      if (data.order.paymentMethod !== payment) throw new Error("The saved checkout used a different payment method. Please try again.");
      if (["cod", "wallet"].includes(data.order.paymentMethod)) { sessionStorage.removeItem("couponCode"); navigate(`/orders/${data.order._id}?result=success`); return; }
      if (data.order.paymentStatus === "paid") { sessionStorage.removeItem("couponCode"); navigate(`/orders/${data.order._id}?result=success`); return; }
      if (!data.razorpayOrder || !Number.isFinite(Number(data.razorpayOrder.amount)) || !data.razorpayOrder.id) {
        throw new Error("We could not start this payment. Open My Orders to retry the payment for this order.");
      }
      const loaded = await loadRazorpay(); if (!loaded) throw new Error("Could not load Razorpay. Please try again.");
      const options = {
        key: data.key, amount: data.razorpayOrder.amount, currency: data.razorpayOrder.currency, name: "MENZO",
        description: `Order ${data.order.orderId}`, order_id: data.razorpayOrder.id,
        prefill: { name: user.name, email: user.email },
        handler: async (response) => {
          try { await api(`/api/orders/${data.order._id}/verify-payment`, { method: "POST", body: response }); sessionStorage.removeItem("couponCode"); navigate(`/orders/${data.order._id}?result=success`); }
          catch (e) { navigate(`/orders/${data.order._id}?result=failure&message=${encodeURIComponent(e.message)}`); }
        },
        modal: { ondismiss: () => { setBusy(false); navigate(`/orders/${data.order._id}?result=failure&message=${encodeURIComponent("Payment was not completed. You can retry it from this order.")}`); } },
      };
      const razorpay = new window.Razorpay(options);
      razorpay.on("payment.failed", async (response) => {
        await api(`/api/orders/${data.order._id}/payment-failure`, { method: "POST", body: response }).catch(() => {});
        navigate(`/orders/${data.order._id}?result=failure&message=${encodeURIComponent(response.error?.description || "Payment failed. Please retry.")}`);
      });
      razorpay.open();
    } catch (e) { setMessage(e.message); setBusy(false); }
  };

  if (error) return <main className="acc-state"><p>{error}</p></main>;
  if (!user || !cart || !quote) return <main className="acc-state"><p>{message || "Loading checkout…"}</p></main>;
  const selected = addresses.find((a) => a._id === addressId);
  return <div className="acc"><Header user={user}/><main className="shop"><div className="shop-wrap shop-wrap--wide">
    <nav className="shop-crumbs" aria-label="Breadcrumb"><Link to="/cart">Your cart</Link><span>/</span><strong>Checkout</strong></nav>
    <div className="shop-head"><h1>Checkout</h1><p>Secure checkout</p></div>
    {message && <p role="alert" className="shop-notice shop-notice--err">{message}</p>}
    <div className="checkout-grid">
      <div className="checkout-main">
        <section className="checkout-card"><div className="checkout-section-title"><span>01</span><h2>Delivery address</h2><Link to="/addresses">Manage addresses</Link></div>
          {addresses.length ? <><div className="checkout-addresses">{addresses.map((a)=><label className={`checkout-address ${addressId===a._id?"is-selected":""}`} key={a._id}><input type="radio" name="address" value={a._id} checked={addressId===a._id} onChange={()=>setAddressId(a._id)}/><span><strong>{a.fullName}</strong>{a.isDefault&&<small>DEFAULT</small>}<span>{a.line1}{a.line2?`, ${a.line2}`:""}</span><span>{a.city}, {a.state} {a.pincode}</span><span>{a.phone}</span></span></label>)}</div><Link className="checkout-add-address" to="/addresses">+ Add another address</Link></> : <Link to="/addresses" className="shop-btn">Add a delivery address</Link>}
          {selected&&<p className="checkout-note">Delivering to {selected.fullName} · {selected.city}</p>}
        </section>
        <section className="checkout-card"><div className="checkout-section-title"><span>02</span><h2>Payment method</h2></div>
          <label className={`checkout-payment ${payment==="razorpay"?"is-selected":""}`}><input type="radio" name="payment" checked={payment==="razorpay"} onChange={()=>changePayment("razorpay")}/><span><strong>Pay online</strong><small>UPI, credit or debit card, net banking</small></span><span className="checkout-payment__mark">RAZORPAY</span></label>
          <label className={`checkout-payment ${payment==="cod"?"is-selected":""}`}><input type="radio" name="payment" checked={payment==="cod"} onChange={()=>changePayment("cod")}/><span><strong>Cash on delivery</strong><small>Pay when your order arrives</small></span></label>
          <label className={`checkout-payment ${payment==="wallet"?"is-selected":""} ${wallet.balance < quote.total?"is-unavailable":""}`}><input type="radio" name="payment" checked={payment==="wallet"} disabled={wallet.balance < quote.total} onChange={()=>changePayment("wallet")}/><span><strong>MENZO Wallet</strong><small>Balance: {rupees(wallet.balance)}{wallet.balance < quote.total?` · Need ${rupees(quote.total - wallet.balance)} more`:" · Balance covers this order"}</small></span><span className="checkout-payment__mark">WALLET</span></label>
        </section>
        <section className="checkout-card checkout-card--items"><div className="checkout-section-title"><span>03</span><h2>Review items</h2><Link to="/cart">Edit cart</Link></div>{cart.items.map((item)=><article className="checkout-item" key={`${item.id}-${item.variantId || item.size || ""}`}><img src={imageUrl(item.image)} alt=""/><div><strong>{item.name}</strong><span>{[item.size && `Size: ${item.size}`, item.color && `Color: ${item.color}`].filter(Boolean).join(" · ")}{(item.size || item.color) ? " · " : ""}Quantity: {item.quantity}</span></div><b>{rupees(item.lineTotal)}</b></article>)}</section>
      </div>
      <aside className="checkout-summary"><h2>Order summary</h2>{quote.couponCode&&<p className="checkout-coupon">✓ {quote.couponCode} applied <span>−{rupees(quote.discount)}</span></p>}<dl><div><dt>Subtotal</dt><dd>{rupees(quote.subtotal)}</dd></div>{quote.discount>0&&<div><dt>Discount ({quote.couponCode})</dt><dd className="cart-coupon__saving">−{rupees(quote.discount)}</dd></div>}<div><dt>Shipping</dt><dd>{quote.shipping?rupees(quote.shipping):payment==="cod"?"Free":"Free with online payment"}</dd></div><div className="cart-summary__total"><dt>Total</dt><dd>{rupees(quote.total)}</dd></div></dl><p className="checkout-summary__note">Delivery in 3–5 working days.</p><button className="shop-btn shop-btn--solid shop-btn--block" disabled={busy||!addresses.length||!cart.canCheckout||(payment==="wallet"&&wallet.balance<quote.total)} onClick={place}>{busy?"Processing…":payment==="cod"?"Place order":payment==="wallet"?"Pay with wallet":"Continue to payment"}</button><p className="checkout-secure">Your payment information is securely encrypted.</p></aside>
    </div>
  </div></main><Footer/></div>;
}
