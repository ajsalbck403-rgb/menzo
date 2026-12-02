import { NavLink, useNavigate } from "react-router";
import { adminApi } from "../services/adminApi";
import AdminNotificationToast from "../components/AdminNotificationToast";
import "../pages/Admin/Admin.css";

const NAV = [
  // Product editing and order details are nested pages; keep their parent
  // section highlighted while navigating those routes.
  { label: "Products", to: "/admin/products", end: false },
  { label: "Categories", to: "/admin/categories" },
  { label: "Inventory", to: "/admin/inventory" },
  { label: "Inventory history", to: "/admin/inventory/history" },
  { label: "Orders", to: "/admin/orders", end: false },
  { label: "Returns & exchanges", to: "/admin/returns" },
  { label: "Coupons", to: "/admin/coupons" },
  { label: "Reviews", to: "/admin/reviews" },
  { label: "Customers", to: "/admin/customers" },
  { label: "Dashboard", to: "/admin/dashboard" },
];

export default function AdminLayout({ admin, children }) {
  const navigate = useNavigate();

  const handleSignOut = async () => {
    try {
      await adminApi("/logout", { method: "POST" });
    } catch {
      // even if the call fails, send them to the login page
    }
    navigate("/admin/login", { replace: true });
  };

  return (
    <div className="adm">
      <aside className="adm-side">
        <div className="adm-brand">
          <p className="adm-brand__logo">MENZO</p>
          <p className="adm-brand__sub">Admin</p>
        </div>

        <nav className="adm-nav" aria-label="Admin">
          {NAV.map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.end ?? true}
              className={({ isActive }) => `adm-nav__item ${isActive ? "is-active" : ""}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="adm-side__foot">
          {admin && <p className="adm-side__user">{admin.email}</p>}
          <button type="button" className="adm-nav__item" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="adm-main">{children}<AdminNotificationToast /></main>
    </div>
  );
}
