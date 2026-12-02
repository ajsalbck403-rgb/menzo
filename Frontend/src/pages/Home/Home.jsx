import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Header, Footer } from "../../components/SiteChrome";
import useOptionalUser from "../../hooks/useOptionalUser";
import { api } from "../../services/api";
import ProductCard from "../../components/ProductCard";
import "../Shop/Shop.css";
import "./Home.css";

const FEATURES = [
  { title: "Free delivery", text: "On all orders above ₹999" },
  { title: "7-day returns & exchange", text: "Easy returns, no questions asked" },
  { title: "Cash on delivery", text: "Pay when your order arrives" },
];

function ProductRow({ id, title, products }) {
  return (
    <section className="home-wrap home-section" id={id}>
      <div className="home-section__head">
        <h2>{title}</h2>
        <Link to="/shop" className="home-section__all">See all</Link>
      </div>
      <div className="shop-grid shop-grid--four">
        {products.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </section>
  );
}

function offerText(coupon) {
  const amount = coupon.type === "percent" ? `${coupon.value}% off` : `₹${Number(coupon.value).toLocaleString("en-IN")} off`;
  return `${amount} on your order`;
}

export default function Home() {
  const { user } = useOptionalUser();
  const [copiedCode, setCopiedCode] = useState("");
  const [products, setProducts] = useState({ newArrivals: [], bestSellers: [] });
  const [coupons, setCoupons] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api("/api/products/home").then(setProducts).catch(() => {}).finally(() => setLoaded(true));
    api("/api/coupons/featured").then((data) => setCoupons(data.items || [])).catch(() => {});
  }, []);

  const copyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(""), 2000);
    } catch {
      // Keep the code visible if clipboard access is unavailable.
    }
  };

  const hasProducts = products.newArrivals.length > 0;

  return (
    <div className="acc">
      <Header user={user} />
      <main className="home">
        <section className="home-hero">
          <div className="home-hero__copy">
            <p className="home-eyebrow">New season · {new Date().getFullYear()}</p>
            <h1>Wear your confidence.</h1>
            <p className="home-hero__text">Discover modern menswear crafted for everyday style. Find your perfect look with MENZO</p>
            <Link to="/shop" className="home-btn">Shop now</Link>
          </div>
        </section>

        <section className="home-wrap home-cat">
          <Link to="/shop" className="home-cat__link" aria-label="Shop all products">
            <div className="home-cat__img" role="img" aria-label="Men's shirts collection" />
            <div className="home-cat__row"><div><h2>Men's Shirts</h2><p>Shop the collection</p></div><span className="home-cat__arrow" aria-hidden="true">→</span></div>
          </Link>
        </section>

        {hasProducts && <ProductRow id="new-arrivals" title="New arrivals" products={products.newArrivals} />}

        {coupons.length > 0 && (
          <section className="home-wrap home-offers" aria-label="Current offers">
            {coupons.map((coupon) => (
              <article className="home-promo" key={coupon.code}>
                <div>
                  <p className="home-eyebrow home-eyebrow--light">Limited offer</p>
                  <h2>{offerText(coupon)}</h2>
                  <p className="home-promo__text">
                    {coupon.minSubtotal > 0 ? `On orders above ₹${Number(coupon.minSubtotal).toLocaleString("en-IN")}. ` : ""}
                    {coupon.maxDiscount && coupon.type === "percent" ? `Maximum discount ₹${Number(coupon.maxDiscount).toLocaleString("en-IN")}. ` : ""}
                    Use this code at checkout.
                  </p>
                </div>
                <button type="button" className="home-promo__code" onClick={() => copyCode(coupon.code)} aria-label={`Copy code ${coupon.code}`}>
                  <span>{copiedCode === coupon.code ? "Copied!" : "Use code"}</span>
                  <strong>{coupon.code}</strong>
                </button>
              </article>
            ))}
          </section>
        )}

        {products.bestSellers.length > 0 && <ProductRow id="best-sellers" title="Best sellers" products={products.bestSellers} />}
        {loaded && !hasProducts && <section className="home-wrap home-section"><p className="shop-empty">New products are on their way. Please check back soon.</p></section>}
        <section className="home-wrap home-features">
          {FEATURES.map((f) => <div key={f.title} className="home-feature"><h3>{f.title}</h3><p>{f.text}</p></div>)}
        </section>
      </main>
      <Footer />
    </div>
  );
}
