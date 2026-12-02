import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Header, Footer } from "../../components/SiteChrome";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";
import ProductCard from "../../components/ProductCard";
import { useCart } from "../../context/CartContext";
import { useWishlist } from "../../context/WishlistContext";
import "./Shop.css";
import "./Cart.css";

export default function WishlistPage() {
  // Sends the customer to the login page when they are not signed in
  const { user, error } = useUser();
  const { ids, refresh: refreshWishlist } = useWishlist();
  const { refresh: refreshCart } = useCart();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [movingId, setMovingId] = useState("");
  const [itemErrors, setItemErrors] = useState({});
  const [movedName, setMovedName] = useState("");

  useEffect(() => {
    if (!user) return;
    api("/api/wishlist")
      .then((data) => setItems(data.items))
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, [user]);

  if (error) {
    return (
      <main className="acc-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="acc-state">
        <p>Loading...</p>
      </main>
    );
  }

  // One click: put the product in the cart. The server also takes it off the wishlist.
  const moveToCart = async (item) => {
    setMovingId(item.id);
    setMovedName("");
    setItemErrors((e) => ({ ...e, [item.id]: "" }));
    try {
      const variants = item.variants || [];
      const savedSize = String(item.size || "").trim().toUpperCase();
      const sizeRequired = variants.some((option) => option.size);
      const variant = sizeRequired
        ? variants.find((option) => String(option.size || "").toUpperCase() === savedSize && option.stock > 0)
        : variants.find((option) => option.stock > 0);
      if (!variant) {
        setItemErrors((e) => ({ ...e, [item.id]: savedSize ? `Saved size ${savedSize} is unavailable. Choose another size on the product page and add it to your wishlist again.` : "Choose a size on the product page and add it to your wishlist again." }));
        return;
      }
      await api("/api/cart/items", { method: "POST", body: { productId: item.id, quantity: 1, size: variant.size, color: variant.color, variantId: variant._id } });
      await Promise.all([refreshWishlist(), refreshCart()]);
      setMovedName(item.name);
    } catch (err) {
      setItemErrors((e) => ({ ...e, [item.id]: err.message }));
    } finally {
      setMovingId("");
    }
  };

  // A heart removed here (or anywhere else) also disappears from this page
  const visible = items.filter((item) => ids.includes(String(item.id)));

  return (
    <div className="acc">
      <Header user={user} />

      <main className="shop">
        <div className="shop-wrap">
          <nav className="shop-crumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <strong>Wishlist</strong>
          </nav>

          <div className="shop-head">
            <h1>Your wishlist</h1>
            <p>
              {loading ? "Loading..." : `${visible.length} ${visible.length === 1 ? "item" : "items"}`}
            </p>
          </div>

          {movedName && (
            <p className="shop-notice" role="status">
              {movedName} was moved to your cart. <Link to="/cart">View cart</Link>
            </p>
          )}

          {loadError ? (
            <p className="shop-empty" role="alert">{loadError}</p>
          ) : loading ? (
            <p className="shop-empty">Loading your wishlist...</p>
          ) : visible.length === 0 ? (
            <div className="shop-empty">
              <p>Your wishlist is empty. Tap the heart on any product to save it here.</p>
              <Link to="/shop" className="shop-btn shop-btn--solid shop-btn--link">
                Browse products
              </Link>
            </div>
          ) : (
            <div className="shop-grid shop-grid--four">
              {visible.map((item) => {
                const variants = item.variants || [];
                const savedSize = String(item.size || "").trim().toUpperCase();
                const sizeRequired = variants.some((variant) => variant.size);
                const selectedVariant = sizeRequired
                  ? variants.find((variant) => String(variant.size || "").toUpperCase() === savedSize && variant.stock > 0)
                  : variants.find((variant) => variant.stock > 0);
                return (
                <ProductCard key={item.id} product={item} unavailable={!item.available}>
                  {savedSize && <p className="shop-card__cat">Saved size: {savedSize}</p>}
                  {!selectedVariant && item.available && <p className="shop-card-error">{savedSize ? `Saved size ${savedSize} is unavailable. Select another size on the product page and save it to your wishlist again.` : "Choose a size on the product page and save it to your wishlist again."}</p>}
                  <button
                    type="button"
                    className="shop-btn shop-btn--solid shop-btn--block"
                    onClick={() => moveToCart(item)}
                    disabled={!item.available || movingId === item.id || !selectedVariant}
                  >
                    {!item.available ? "Unavailable" : movingId === item.id ? "Adding..." : "Add to cart"}
                  </button>
                  {itemErrors[item.id] && (
                    <p className="shop-card-error" role="alert">{itemErrors[item.id]}</p>
                  )}
                </ProductCard>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
