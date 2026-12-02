import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Header, Footer } from "../../components/SiteChrome";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";
import { useCart } from "../../context/CartContext";
import { imageUrl, rupees } from "../../utils/shopUtils";
import "./Shop.css";
import "./Cart.css";

export default function CartPage() {
  const navigate = useNavigate();
  // Sends the customer to the login page when they are not signed in
  const { user, error } = useUser();
  const { refresh: refreshCartCount } = useCart();

  const [cart, setCart] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [rowErrors, setRowErrors] = useState({});
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [couponInput, setCouponInput] = useState(() => sessionStorage.getItem("couponCode") || "");
  const [coupon, setCoupon] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);

  const applyCoupon = async () => {
    setCouponBusy(true);
    try {
      const result = await api("/api/orders/quote", { method: "POST", body: { couponCode: couponInput } });
      if (couponInput.trim() && !result.couponCode) {
        sessionStorage.removeItem("couponCode"); setCoupon(null);
        setCheckResult({ type: "err", text: result.couponError || "That coupon code is not valid." });
      } else {
        const normalized = result.couponCode || "";
        if (normalized) sessionStorage.setItem("couponCode", normalized); else sessionStorage.removeItem("couponCode");
        setCoupon(result); setCheckResult({ type: "ok", text: normalized ? `${normalized} applied.` : "Coupon removed." });
      }
    } catch (err) { setCheckResult({ type: "err", text: err.message }); }
    finally { setCouponBusy(false); }
  };

  const load = useCallback(async () => {
    try {
      const data = await api("/api/cart");
      setCart(data);
      setLoadError("");
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  useEffect(() => {
    if (!user || !cart) return;
    const saved = sessionStorage.getItem("couponCode") || "";
    api("/api/orders/quote", { method: "POST", body: { couponCode: saved } })
      .then((result) => { setCoupon(result); if (saved && !result.couponCode) sessionStorage.removeItem("couponCode"); })
      .catch(() => {});
  }, [user, cart]);

  if (error) {
    return (
      <main className="acc-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!user || (!cart && !loadError)) {
    return (
      <main className="acc-state">
        <p>Loading your cart...</p>
      </main>
    );
  }

  const setRowError = (id, message) => setRowErrors((e) => ({ ...e, [id]: message }));

  const changeQuantity = async (item, quantity) => {
    const rowId = `${item.id}-${item.variantId || item.size || "default"}`;
    setBusyId(rowId);
    setRowError(rowId, "");
    setCheckResult(null);
    try {
      await api(`/api/cart/items/${item.id}?variantId=${encodeURIComponent(item.variantId || "")}`, { method: "PATCH", body: { quantity } });
    } catch (err) {
      setRowError(rowId, err.message);
    } finally {
      // Always show what the server says now, even after an error
      await Promise.all([load(), refreshCartCount()]);
      setBusyId("");
    }
  };

  const removeItem = async (item) => {
    const rowId = `${item.id}-${item.variantId || item.size || "default"}`;
    setBusyId(rowId);
    setCheckResult(null);
    try {
      await api(`/api/cart/items/${item.id}?variantId=${encodeURIComponent(item.variantId || "")}`, { method: "DELETE" });
    } catch (err) {
      setRowError(rowId, err.message);
    } finally {
      await Promise.all([load(), refreshCartCount()]);
      setBusyId("");
    }
  };

  const handleCheckout = async () => {
    setChecking(true);
    setCheckResult(null);
    try {
      // This quote rebuilds the cart from current product prices and stock.
      // Use it as the checkout gate instead of making a separate validation
      // request that can fail independently and block a valid cart.
      const data = await api("/api/orders/quote", { method: "POST", body: { couponCode: sessionStorage.getItem("couponCode") || "" } });
      setCoupon(data);
      navigate("/checkout");
    } catch (err) {
      setCheckResult({ type: "err", text: err.status ? `${err.message} (HTTP ${err.status})` : err.message });
    } finally {
      await Promise.all([load(), refreshCartCount()]);
      setChecking(false);
    }
  };

  const items = cart?.items || [];
  const validCount = items.filter((i) => i.valid).reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="acc">
      <Header user={user} />

      <main className="shop">
        <div className="shop-wrap shop-wrap--wide">
          <nav className="shop-crumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <strong>Cart</strong>
          </nav>

          <div className="shop-head cart-heading">
            <h1>Shopping cart</h1>
            <p>{items.length} {items.length === 1 ? "product" : "products"}</p>
          </div>

          {loadError ? (
            <p className="shop-empty" role="alert">{loadError}</p>
          ) : items.length === 0 ? (
            <div className="shop-empty">
              <p>Your cart is empty.</p>
              <Link to="/shop" className="shop-btn shop-btn--solid shop-btn--link">
                Browse products
              </Link>
            </div>
          ) : (
            <div className="cart-layout">
              <ul className="cart-list">
                {items.map((item) => {
                  const rowId = `${item.id}-${item.variantId || item.size || "default"}`;
                  const busy = busyId === rowId;
                  const maxQuantity = Math.min(item.stock, cart.maxPerOrder);

                  return (
                    <li key={rowId} className={`cart-item ${item.valid ? "" : "is-invalid"}`}>
                      <Link to={`/products/${item.id}`} className="cart-item__img">
                        {item.image ? <img src={imageUrl(item.image)} alt="" /> : <span />}
                      </Link>

                      <div>
                        <p className="cart-item__name">
                          <Link to={`/products/${item.id}`}>{item.name}</Link>
                        </p>
                        <p className="cart-item__price">
                          {rupees(item.unitPrice)}
                          {item.discountPrice && <s>{rupees(item.price)}</s>}
                        </p>
                        {(item.size || item.color) && <small className="cart-item__size">{[item.size && `Size: ${item.size}`, item.color && `Color: ${item.color}`].filter(Boolean).join(" · ")}</small>}

                        {item.issue && <p className="cart-item__issue" role="alert">{item.issue}</p>}
                        {rowErrors[rowId] && (
                          <p className="cart-item__issue" role="alert">{rowErrors[rowId]}</p>
                        )}

                        <div className="cart-item__controls">
                          {item.available && (
                            <div className="shop-qty" role="group" aria-label={`Quantity of ${item.name}`}>
                              <button
                                type="button"
                                onClick={() => changeQuantity(item, item.quantity - 1)}
                                disabled={busy || item.quantity <= 1}
                                aria-label="Decrease quantity"
                              >
                                −
                              </button>
                              <span aria-live="polite">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() => changeQuantity(item, item.quantity + 1)}
                                disabled={busy || item.quantity >= maxQuantity}
                                aria-label="Increase quantity"
                              >
                                +
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            className="cart-item__remove"
                            onClick={() => removeItem(item)}
                            disabled={busy}
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      <p className="cart-item__total">
                        {item.valid ? rupees(item.lineTotal) : "—"}
                        {item.valid && item.quantity > 1 && (
                          <small>{item.quantity} × {rupees(item.unitPrice)}</small>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>

              <aside className="cart-summary" aria-label="Order summary">
                <h2>Order summary</h2>
                <div className="cart-coupon">
                  <input aria-label="Coupon code" placeholder="Enter coupon code" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} />
                  <button type="button" className="shop-btn shop-btn--solid" onClick={applyCoupon} disabled={couponBusy}>{couponBusy ? "Applying…" : coupon?.couponCode ? "Applied" : "Apply"}</button>
                </div>
                {coupon?.couponCode && <p className="cart-coupon__success">✓ {coupon.couponCode} applied — you save {rupees(coupon.discount)}.</p>}
                <dl>
                  <div>
                    <dt>Subtotal · {validCount} items</dt>
                    <dd>{rupees(coupon?.subtotal ?? cart.total)}</dd>
                  </div>
                  {!!coupon?.discount && <div><dt>Discount{coupon.couponCode ? ` (${coupon.couponCode})` : ""}</dt><dd className="cart-coupon__saving">−{rupees(coupon.discount)}</dd></div>}
                  <div><dt>Shipping</dt><dd>{coupon ? coupon.shipping ? rupees(coupon.shipping) : "Free" : "Calculated at checkout"}</dd></div>
                  <div className="cart-summary__total">
                    <dt>Total</dt>
                    <dd>{rupees(coupon?.total ?? cart.total)}</dd>
                  </div>
                </dl>
                <p className="cart-summary__help">Shipping is calculated at checkout. Cash on delivery available.</p>

                {checkResult && (
                  <p
                    className={checkResult.type === "ok" ? "shop-notice" : "shop-notice shop-notice--err"}
                    role={checkResult.type === "ok" ? "status" : "alert"}
                  >
                    {checkResult.text}
                  </p>
                )}

                <button
                  type="button"
                  className="shop-btn shop-btn--solid shop-btn--block"
                  disabled={!cart.canCheckout || checking || Boolean(busyId)}
                  onClick={handleCheckout}
                >
                  {checking ? "Checking..." : "Proceed to checkout"}
                </button>

                {!cart.canCheckout && (
                  <p className="cart-summary__help">
                    Fix or remove the items marked in red to continue.
                  </p>
                )}

                <Link to="/shop" className="cart-continue">Continue shopping</Link>
              </aside>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
