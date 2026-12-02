import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Header, Footer } from "../../components/SiteChrome";
import useOptionalUser from "../../hooks/useOptionalUser";
import { api } from "../../services/api";
import ProductCard from "../../components/ProductCard";
import WishlistButton from "../../components/WishlistButton";
import { useCart } from "../../context/CartContext";
import { useWishlist } from "../../context/WishlistContext";
import { imageUrl, percentOff, rupees } from "../../utils/shopUtils";
import "./Shop.css";

/* ---------- Image gallery with zoom ---------- */
function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");

  // The zoom follows the mouse, so the part you point at gets bigger
  const handleMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    const y = ((e.clientY - box.top) / box.height) * 100;
    setOrigin(`${x}% ${y}%`);
  };

  return (
    <div className="shop-gallery">
      <div
        className={`shop-zoom ${zoomed ? "is-zoomed" : ""}`}
        onMouseEnter={() => setZoomed(true)}
        onMouseLeave={() => setZoomed(false)}
        onMouseMove={handleMove}
      >
        <img src={imageUrl(images[index])} alt={`${name}, image ${index + 1}`} style={{ transformOrigin: origin }} />
      </div>

      <button
        type="button"
        className="shop-zoom__btn"
        aria-pressed={zoomed}
        onClick={() => setZoomed((z) => !z)}
      >
        {zoomed ? "Zoom out" : "Zoom in"}
      </button>

      {images.length > 1 && (
        <ul className="shop-thumbs" aria-label="Product images">
          {images.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                className={i === index ? "is-active" : ""}
                aria-label={`Show image ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => setIndex(i)}
              >
                <img src={imageUrl(src)} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function stockInfo(product) {
  if (!product.inStock) return { label: "Currently unavailable", tone: "bad" };
  if (product.stock <= 5) return { label: `Only ${product.stock} left`, tone: "warn" };
  return { label: "In stock", tone: "ok" };
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useOptionalUser();
  const { refresh: refreshCart } = useCart();
  const { refresh: refreshWishlist } = useWishlist();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [error, setError] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [selectedSize, setSelectedSize] = useState("");
  const [pendingSize, setPendingSize] = useState("");
  const [pendingVariantId, setPendingVariantId] = useState("");
  const [sizeDialogOpen, setSizeDialogOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [cartMessage, setCartMessage] = useState({ type: "", text: "" });

  useEffect(() => {
    let active = true;
    setProduct(null);
    setError("");
    setQuantity(1);
    setSelectedSize("");
    setPendingSize("");
    setSizeDialogOpen(false);
    setCartMessage({ type: "", text: "" });
    window.scrollTo({ top: 0 });

    api(`/api/products/${id}`)
      .then((data) => {
        if (active) setProduct(data.product);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 404) {
          // Deleted, unpublished or never existed: send the customer back to the list
          navigate("/shop", {
            replace: true,
            state: { notice: "That product is no longer available. Here is what we have right now." },
          });
        } else {
          setError(err.message);
        }
      });

    api(`/api/products/${id}/related`)
      .then((data) => {
        if (active) setRelated(data.items);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [id, navigate]);

  if (error) {
    return (
      <div className="acc">
        <Header user={user} />
        <main className="shop">
          <div className="shop-wrap">
            <p className="shop-empty" role="alert">{error}</p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="acc">
        <Header user={user} />
        <main className="shop">
          <div className="shop-wrap">
            <p className="shop-empty">Loading product...</p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const off = percentOff(product.price, product.discountPrice);
  const stock = stockInfo(product);
  const availableVariants = (product.variants || []).filter((variant) => variant.stock > 0);
  const selectedVariant = product.variants?.find((variant) => variant._id === pendingVariantId || variant._id === selectedSize);
  const maxQuantity = Math.min(selectedVariant?.stock ?? product.stock, product.maxPerOrder);

  const handleAddToCart = async (variant = selectedVariant) => {
    if (!user) {
      navigate("/login");
      return;
    }

    setAdding(true);
    setCartMessage({ type: "", text: "" });
    try {
      if (!variant?._id || variant.stock < quantity) throw new Error("This variant is out of stock. Choose another option.");
      await api("/api/cart/items", { method: "POST", body: { productId: product.id, quantity, size: variant.size || "", color: variant.color || "", variantId: variant._id } });
      setCartMessage({ type: "ok", text: "Added to your cart." });
      // The bag count changes, and the heart is removed once a product is in the cart
      refreshCart();
      refreshWishlist();
    } catch (err) {
      setCartMessage({ type: "err", text: err.message });
    } finally {
      setAdding(false);
    }
  };

  const startAddToCart = () => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (availableVariants.length) {
      setPendingSize(selectedSize);
      setPendingVariantId("");
      setSizeDialogOpen(true);
      return;
    }
    setCartMessage({ type: "err", text: "This product has no available variants." });
  };

  const confirmSizeAndAdd = async () => {
    const chosen = product.variants.find((variant) => variant._id === pendingVariantId);
    if (!chosen || chosen.stock <= 0) return;
    setSelectedSize(pendingSize);
    setSizeDialogOpen(false);
    await handleAddToCart(chosen);
  };

  return (
    <div className="acc">
      <Header user={user} />

      <main className="shop">
        <div className="shop-wrap">
          <nav className="shop-crumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <Link to="/shop">Shop</Link>
            <span>/</span>
            <Link to={`/shop?category=${product.category.id}`}>{product.category.name}</Link>
            <span>/</span>
            <strong>{product.name}</strong>
          </nav>

          <div className="shop-detail">
            <Gallery key={product.id} images={product.images} name={product.name} />

            <div className="shop-info">
              <p className="shop-info__cat">{product.category.name}</p>
              <h1>{product.name}</h1>

              <div className="shop-info__price">
                <strong>{rupees(product.finalPrice)}</strong>
                {off > 0 && (
                  <>
                    <s>{rupees(product.price)}</s>
                    <span className="shop-badge">{off}% off</span>
                  </>
                )}
              </div>

              <p className={`shop-stock shop-stock--${stock.tone}`}>{stock.label}</p>

              {!product.inStock && (
                <p className="shop-note">
                  This product is out of stock for now. Save it to your wishlist, or look at
                  similar products below.
                </p>
              )}

              {product.inStock && (
                <div className="shop-buy">
                  <div className="shop-qty" role="group" aria-label="Quantity">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label="Decrease quantity"
                    >
                      −
                    </button>
                    <span aria-live="polite">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                      disabled={quantity >= maxQuantity}
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    className="shop-btn shop-btn--solid shop-buy__add"
                    onClick={startAddToCart}
                    disabled={adding}
                  >
                    {adding ? "Adding..." : "Add to cart"}
                  </button>

                  <WishlistButton productId={product.id} sizes={product.sizes || []} className="shop-heart--bordered" />
                </div>
              )}

              {!product.inStock && (
                <div className="shop-buy">
                  <button type="button" className="shop-btn shop-btn--solid shop-buy__add" disabled>
                    Unavailable
                  </button>
                  <WishlistButton productId={product.id} sizes={product.sizes || []} className="shop-heart--bordered" />
                </div>
              )}

              {product.inStock && (
                <p className="shop-hint">
                  {maxQuantity < product.stock || product.stock > product.maxPerOrder
                    ? `Up to ${product.maxPerOrder} per order.`
                    : `Up to ${maxQuantity} available.`}
                </p>
              )}

              {cartMessage.text && (
                <p
                  className={cartMessage.type === "ok" ? "shop-notice" : "shop-notice shop-notice--err"}
                  role={cartMessage.type === "ok" ? "status" : "alert"}
                >
                  {cartMessage.text}
                  {cartMessage.type === "ok" && (
                    <>
                      {" "}
                      <Link to="/cart">View cart</Link>
                    </>
                  )}
                </p>
              )}

              <div className="shop-section">
                <h2>Description</h2>
                <p className="shop-desc">{product.description}</p>
              </div>

              {product.highlights.length > 0 && (
                <div className="shop-section">
                  <h2>Highlights</h2>
                  <ul className="shop-highlights">
                    {product.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <ProductReviews productId={product.id} user={user} navigate={navigate} />

          {related.length > 0 && (
            <section className="shop-related" aria-labelledby="related-title">
              <h2 id="related-title">You may also like</h2>
              <div className="shop-grid shop-grid--four">
                {related.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {sizeDialogOpen && (
        <div className="shop-size-overlay" onMouseDown={(event) => event.target === event.currentTarget && setSizeDialogOpen(false)}>
          <section className="shop-size-dialog" role="dialog" aria-modal="true" aria-labelledby="shop-size-title">
            <p className="shop-info__cat">CHOOSE YOUR FIT</p>
            <h2 id="shop-size-title">Select a size</h2>
            <p>Choose your size before adding this product to your cart.</p>
            <div className="shop-size-options" role="group" aria-label="Available sizes">
              {product.variants.map((variant) => (
                <button key={variant._id} type="button" disabled={variant.stock <= 0} className={pendingVariantId === variant._id ? "is-selected" : ""} aria-label={`${[variant.size, variant.color].filter(Boolean).join(" ") || "One size"}, ${variant.stock > 0 ? `${variant.stock} available` : "out of stock"}`} aria-pressed={pendingVariantId === variant._id} onClick={() => { setPendingSize(variant.size); setPendingVariantId(variant._id); }}>
                  <span>{[variant.size, variant.color].filter(Boolean).join(" · ") || "One size"}</span>
                  <small>{variant.stock > 0 ? `${variant.stock} available` : "Out of stock"}</small>
                </button>
              ))}
            </div>
            <div className="shop-size-dialog__actions">
              <button type="button" className="shop-btn" onClick={() => setSizeDialogOpen(false)}>Cancel</button>
              <button type="button" className="shop-btn shop-btn--solid" disabled={!pendingVariantId || adding} onClick={confirmSizeAndAdd}>{adding ? "Adding…" : "Done"}</button>
            </div>
          </section>
        </div>
      )}

      <Footer />
    </div>
  );
}

function ProductReviews({ productId, user, navigate }) {
  const [data, setData] = useState({ reviews: [], total: 0, rating: 0 });
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api(`/api/reviews/product/${productId}`).then(setData).catch(() => {});
  useEffect(() => { load(); }, [productId]);

  const submit = async (event) => {
    event.preventDefault();
    if (!user) { navigate("/login"); return; }
    setBusy(true); setMessage("");
    try {
      const result = await api("/api/reviews", { method: "POST", body: { productId, rating: Number(rating), comment } });
      setMessage(result.message);
      setComment("");
      await load();
    } catch (error) {
      if (error.status === 404) {
        setMessage("The review service is not loaded yet. Restart the backend server, refresh this page, and try again.");
      } else if (error.status >= 500) {
        setMessage("The review could not be saved because the server had an error. Check the backend console and try again.");
      } else {
        setMessage(error.message);
      }
    }
    finally { setBusy(false); }
  };

  return (
    <section className="shop-reviews" aria-labelledby="reviews-title">
      <div className="shop-reviews__heading">
        <div><p className="shop-info__cat">Customer feedback</p><h2 id="reviews-title">Reviews</h2></div>
        <p>{data.total ? `★ ${data.rating} · ${data.total} ${data.total === 1 ? "review" : "reviews"}` : "No approved reviews yet"}</p>
      </div>
      <div className="shop-reviews__list">
        {data.reviews.map((review) => (
          <article className="shop-review" key={review._id}>
            <div className="shop-review__stars" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</div>
            <p>{review.comment}</p>
            <small>{review.customerName} · {new Date(review.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</small>
          </article>
        ))}
      </div>
      <form className="shop-review-form" onSubmit={submit}>
        <h3>Write a review</h3>
        <p>Reviews are available after your order has been delivered and will appear after approval.</p>
        <label>Rating<select value={rating} onChange={(event) => setRating(event.target.value)}><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select></label>
        <label>Your review<textarea required minLength={5} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="What did you think of this product?" /></label>
        {message && <p role="status" className="shop-review-form__message">{message}</p>}
        <button type="submit" className="shop-btn shop-btn--solid" disabled={busy || comment.trim().length < 5}>{busy ? "Sending…" : user ? "Submit for review" : "Sign in to review"}</button>
      </form>
    </section>
  );
}
