import { NavLink, useLocation, useNavigate } from "react-router";
import { api } from "../services/api";
import { Header, Footer } from "../components/SiteChrome";
import "../pages/Account/Account.css";

function initials(name) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "M"
  );
}

export default function AccountLayout({ user, crumb, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const clientId = `MZ-CL-${String(user.id).slice(-4).toUpperCase()}`;

  const handleLogout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // even if the call fails, send the user to login
    }
    navigate("/login", { replace: true });
  };

  return (
    <div className="acc">
      <Header user={user} />

      <div className="acc-bar">
        <p>
          <span>Atelier account</span>
          <span className="acc-bar__sep">/</span>
          <strong>{crumb}</strong>
        </p>
        <span className="acc-bar__id">Client ID: {clientId}</span>
      </div>

      <div className="acc-body">
        <aside className="acc-side">
          <div className="acc-member">
            <span className="acc-avatar">{initials(user.name)}</span>
            <div>
              <p className="acc-member__label">Member</p>
              <p className="acc-member__name">{user.name}</p>
              {user.isVerified && <p className="acc-member__ok">● Email verified</p>}
            </div>
          </div>

          <nav className="acc-nav" aria-label="Account">
            <NavLink to="/orders" className={({ isActive }) => `acc-nav__item ${isActive ? "is-active" : ""}`}>
              My Orders
            </NavLink>
            <NavLink to="/wishlist" className={({ isActive }) => `acc-nav__item ${isActive ? "is-active" : ""}`}>
              Wishlist
            </NavLink>
            <NavLink to="/wallet" className={({ isActive }) => `acc-nav__item ${isActive ? "is-active" : ""}`}>
              Wallet
            </NavLink>
            <NavLink to="/profile" className={({ isActive }) => `acc-nav__item ${isActive ? "is-active" : ""}`}>
              Profile
            </NavLink>
            <NavLink to="/addresses" className={({ isActive }) => `acc-nav__item ${isActive ? "is-active" : ""}`}>
              Address Book
            </NavLink>
            <NavLink to="/orders?view=returns" className={({ isActive }) => `acc-nav__item ${isActive && location.search.includes("returns") ? "is-active" : ""}`}>
              Returns &amp; Exchange
            </NavLink>
            <button type="button" className="acc-nav__item acc-nav__logout" onClick={handleLogout}>
              Log out
            </button>
          </nav>

          <div className="acc-stylist">
            <p className="acc-stylist__title">Personal stylist</p>
            <p className="acc-stylist__text">
              Need alterations guidance or bespoke sizing for upcoming seasonal lines?
            </p>
            {/* Replace the number after wa.me/ with your WhatsApp number (country code, no +) */}
            <a href="https://wa.me/919567696132" target="_blank" rel="noreferrer">
              Connect via WhatsApp →
            </a>
          </div>
        </aside>

        <main className="acc-main">{children}</main>
      </div>

      <Footer />
    </div>
  );
}
