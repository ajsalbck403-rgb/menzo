import { useState } from "react";
import { useWishlist } from "../context/WishlistContext";

// Heart button. Used on product cards and on the product page.
export default function WishlistButton({ productId, sizes = [], className = "" }) {
  const { has, toggle, loggedIn } = useWishlist();
  const liked = has(productId);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedSize, setSelectedSize] = useState("");

  const handleClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (liked) {
      toggle(productId);
    } else if (sizes.length && loggedIn) {
      setSelectedSize("");
      setDialogOpen(true);
    } else {
      toggle(productId);
    }
  };

  const saveWithSize = () => {
    if (!selectedSize) return;
    setDialogOpen(false);
    toggle(productId, selectedSize);
  };

  return (
    <>
      <button
        type="button"
        className={`shop-heart ${liked ? "is-on" : ""} ${className}`}
        aria-label={liked ? "Remove from wishlist" : "Add to wishlist"}
        aria-pressed={liked}
        onClick={handleClick}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      </button>
      {dialogOpen && (
        <div className="shop-size-overlay" onMouseDown={(event) => event.target === event.currentTarget && setDialogOpen(false)}>
          <section className="shop-size-dialog" role="dialog" aria-modal="true" aria-labelledby={`wishlist-size-${productId}`}>
            <p className="shop-info__cat">SAVE YOUR SIZE</p>
            <h2 id={`wishlist-size-${productId}`}>Choose a size</h2>
            <p>We’ll remember this size in your wishlist.</p>
            <div className="shop-size-options" role="group" aria-label="Available sizes">
              {sizes.map((size) => <button key={size} type="button" className={selectedSize === size ? "is-selected" : ""} aria-pressed={selectedSize === size} onClick={() => setSelectedSize(size)}>{size}</button>)}
            </div>
            <div className="shop-size-dialog__actions">
              <button type="button" className="shop-btn" onClick={() => setDialogOpen(false)}>Cancel</button>
              <button type="button" className="shop-btn shop-btn--solid" disabled={!selectedSize} onClick={saveWithSize}>Save to wishlist</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
