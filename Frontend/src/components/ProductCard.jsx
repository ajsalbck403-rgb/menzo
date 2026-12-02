import { Link } from "react-router";
import WishlistButton from "./WishlistButton";
import { imageUrl, percentOff, rupees } from "../utils/shopUtils";

export default function ProductCard({ product, unavailable = false, children }) {
  const off = percentOff(product.price, product.discountPrice);

  return (
    <article className={`shop-card ${unavailable ? "is-unavailable" : ""}`}>
      <div className="shop-card__media">
        <Link to={`/products/${product.id}`} aria-label={product.name}>
          {product.image ? (
            <img src={imageUrl(product.image)} alt={product.name} loading="lazy" />
          ) : (
            <span className="shop-card__noimg" />
          )}
        </Link>
        {off > 0 && !unavailable && <span className="shop-card__off">{off}% off</span>}
        {unavailable && <span className="shop-card__off shop-card__off--dark">Unavailable</span>}
        <WishlistButton productId={product.id} sizes={product.sizes || []} className="shop-card__heart" />
      </div>

      <div className="shop-card__row">
        <h3>
          <Link to={`/products/${product.id}`}>{product.name}</Link>
        </h3>
        <p className="shop-card__price">
          {product.discountPrice ? (
            <>
              <span>{rupees(product.discountPrice)}</span>
              <s>{rupees(product.price)}</s>
            </>
          ) : (
            <span>{rupees(product.price)}</span>
          )}
        </p>
      </div>
      {product.category && <p className="shop-card__cat">{product.category.name}</p>}
      {children}
    </article>
  );
}
