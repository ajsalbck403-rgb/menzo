import { Link, useNavigate } from "react-router";
import { useEffect, useState } from "react";
import NotificationBell from "./NotificationBell";
import { useWishlist } from "../context/WishlistContext";
import { useCart } from "../context/CartContext";
import { api } from "../services/api";
import { imageUrl, rupees } from "../utils/shopUtils";
import "../pages/Shop/Shop.css";
import "../pages/Account/Account.css";

export function Icon({ children }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// `user` is the signed-in user, or null/undefined for guests
export function Header({ user }) {
  const { count } = useWishlist();
  const { count: cartCount } = useCart();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) {
      setSuggestions([]);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      api(`/api/products?search=${encodeURIComponent(query)}&page=1&limit=5&sort=name_asc`)
        .then((data) => { if (active) setSuggestions(data.items || []); })
        .catch(() => { if (active) setSuggestions([]); });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [search]);

  const submitSearch = (event) => {
    event.preventDefault();
    const query = search.trim();
    if (!query) return;
    setSearchOpen(false);
    setSuggestions([]);
    navigate(`/shop?search=${encodeURIComponent(query)}`);
  };

  return (
    <>
    <header className="acc-header">
      <nav className="acc-header__nav">
        <Link to="/">Home</Link>
        <Link to="/shop">Shop</Link>
        <Link to="/shop?offers=1">Offers</Link>
      </nav>

      <Link to="/" className="acc-header__logo">
        MENZO
      </Link>

      <div className="acc-header__icons">
        <button type="button" aria-label="Search" aria-expanded={searchOpen} className="acc-icon-btn" onClick={() => { setSearchOpen((open) => !open); setSearch(""); setSuggestions([]); }}>
          <Icon>
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </Icon>
        </button>
        <Link
          to="/wishlist"
          aria-label={count > 0 ? `Wishlist, ${count} items` : "Wishlist"}
          className="acc-icon-btn acc-heart"
        >
          <Icon>
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </Icon>
          {count > 0 && <span className="acc-heart__badge">{count > 9 ? "9+" : count}</span>}
        </Link>

        {user && <NotificationBell />}

        <Link
          to={user ? "/profile" : "/login"}
          aria-label={user ? "Account" : "Sign in"}
          className="acc-icon-btn"
        >
          <Icon>
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </Icon>
        </Link>
        <Link
          to="/cart"
          aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
          className="acc-icon-btn acc-heart"
        >
          <Icon>
            <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </Icon>
          {cartCount > 0 && <span className="acc-heart__badge">{cartCount > 9 ? "9+" : cartCount}</span>}
        </Link>
      </div>
    </header>
    {searchOpen && <form className="acc-header-search" role="search" onSubmit={submitSearch}>
      <div className="acc-header-search__field">
        <input autoFocus type="search" aria-label="Search products" aria-autocomplete="list" aria-expanded={suggestions.length > 0} placeholder="Search shirts, styles, products..." value={search} onChange={(event) => setSearch(event.target.value)} />
        {suggestions.length > 0 && <div className="acc-search-suggestions" role="listbox" aria-label="Product suggestions">
          {suggestions.map((product) => <Link key={product.id} role="option" to={`/products/${product.id}`} onClick={() => { setSearchOpen(false); setSearch(""); setSuggestions([]); }}>
            {product.image && <img src={imageUrl(product.image)} alt="" />}
            <span>{product.name}<small>{rupees(product.finalPrice ?? product.discountPrice ?? product.price)}</small></span>
          </Link>)}
        </div>}
      </div>
      <button type="submit" disabled={!search.trim()}>Search</button>
      <button type="button" className="acc-header-search__close" onClick={() => { setSearchOpen(false); setSearch(""); setSuggestions([]); }} aria-label="Close search">×</button>
    </form>}
    </>
  );
}

export function Footer() {
  return (
    <footer className="acc-footer">
      <div className="acc-footer__grid">
        <div>
          <p className="acc-footer__logo">MENZO</p>
          <p className="acc-footer__tag">
            Modern essentials for the considered wardrobe.
            <br />
            Shirts and pants, tailored for everyday.
          </p>
        </div>

        <div>
          <h4>Shop</h4>
          <span>Shirts</span>
          <span>New Arrivals</span>
          <span>Offers</span>
        </div>

        <div>
          <h4>Help</h4>
          <span>FAQ</span>
          <span>Shipping</span>
          <span>Returns &amp; Exchange</span>
          <span>Size Guide</span>
        </div>

        <div>
          <h4>Company</h4>
          <span>About Us</span>
          <span>Contact</span>
          <span>Privacy Policy</span>
          <span>Terms</span>
        </div>
      </div>

      <div className="acc-footer__bottom">
        <span>© {new Date().getFullYear()} MENZO. All rights reserved.</span>
        <span>Instagram · Facebook · YouTube</span>
      </div>
    </footer>
  );
}
