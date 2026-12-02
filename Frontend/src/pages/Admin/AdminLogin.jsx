import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { adminApi } from "../../services/adminApi";
import "../Login/Login.css";
import "./Admin.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AdminLogin() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (!form.email.trim()) next.email = "Enter your email address.";
    else if (!EMAIL_RE.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (!form.password) next.password = "Enter your password.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setServerError("");
    try {
      await adminApi("/login", {
        method: "POST",
        body: { email: form.email.trim(), password: form.password },
      });
      navigate("/admin/dashboard", { replace: true });
    } catch (err) {
      setServerError(err.status ? err.message : "Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login">
      <section className="login__hero" aria-hidden="true">
        <span className="login__hero-logo">MENZO</span>
        <div className="login__hero-copy">
          <h2>Dress with intent.</h2>
          <p>Shirts and pants made to be worn, repeated and remembered.</p>
        </div>
      </section>

      <section className="login__panel">
        <form className="login__form" onSubmit={handleSubmit} noValidate>
          <span className="login__logo">
            MENZO<span className="login__admin-tag">Admin</span>
          </span>
          <h1>Welcome back</h1>
          <p className="login__sub">Sign in to manage products, customers and orders.</p>

          {serverError && (
            <div className="login__alert" role="alert">
              {serverError}
            </div>
          )}

          <label className="field" htmlFor="email">
            <span className="field__label">Email address</span>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={handleChange}
              aria-invalid={!!errors.email}
            />
            {errors.email && <span className="field__error">{errors.email}</span>}
          </label>

          <label className="field" htmlFor="password">
            <span className="field__label">Password</span>
            <div className="field__password">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                value={form.password}
                onChange={handleChange}
                aria-invalid={!!errors.password}
              />
              <button
                type="button"
                className="field__toggle"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
            {errors.password && <span className="field__error">{errors.password}</span>}
          </label>

          <button type="submit" className="btn btn--solid" disabled={loading}>
            {loading ? "Signing in..." : "Sign in"}
          </button>

          <p className="login__foot">
            Not an admin? <Link to="/login" className="login__link">Go to store sign in</Link>
          </p>
        </form>
      </section>
    </main>
  );
}
