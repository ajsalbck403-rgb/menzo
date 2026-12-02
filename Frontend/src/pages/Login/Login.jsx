import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import "./Login.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GOOGLE_SCRIPT = "https://accounts.google.com/gsi/client";

// Loads Google's sign-in library once
function loadGoogleScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }

    const existing = document.querySelector(`script[src="${GOOGLE_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener("load", resolve);
      existing.addEventListener("error", reject);
      return;
    }

    const script = document.createElement("script");
    script.src = GOOGLE_SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

export default function Login() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "", remember: false });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [serverError, setServerError] = useState("");

  // Load Google's library early so the popup opens instantly on click
  useEffect(() => {
    if (GOOGLE_CLIENT_ID) loadGoogleScript().catch(() => {});
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (!form.email.trim()) next.email = "Enter your email address.";
    else if (!EMAIL_RE.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (!form.password) next.password = "Enter your password.";
    else if (form.password.length < 8) next.password = "Password must be at least 8 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setServerError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error?.code === "EMAIL_NOT_VERIFIED") {
          navigate("/verify-otp", { state: { email: form.email.trim() } });
          return;
        }
        setServerError(data.error?.message || "Could not sign in. Try again.");
        return;
      }

      navigate("/profile", { replace: true });
    } catch {
      setServerError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  const sendGoogleCode = async (code) => {
    setGoogleLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/google/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.error?.message || "Google sign-in failed. Try again.");
        return;
      }
      navigate("/continue-google", {
        replace: true,
        state: { ticket: data.ticket, profile: data.profile },
      });
    } catch {
      setServerError("Could not connect to the server.");
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (!GOOGLE_CLIENT_ID) {
      setServerError("Google sign-in is not set up yet.");
      return;
    }

    setServerError("");

    try {
      await loadGoogleScript();
    } catch {
      setServerError("Could not load Google sign-in. Check your internet connection.");
      return;
    }

    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "openid email profile",
      ux_mode: "popup",
      callback: (response) => {
        if (response.error || !response.code) {
          if (response.error !== "access_denied") {
            setServerError("Google sign-in failed. Try again.");
          }
          return;
        }
        sendGoogleCode(response.code);
      },
      error_callback: (err) => {
        if (err?.type !== "popup_closed") {
          setServerError("Could not open the Google window. Allow pop-ups and try again.");
        }
      },
    });

    client.requestCode();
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
          <span className="login__logo">MENZO</span>
          <h1>Welcome back</h1>
          <p className="login__sub">Sign in to continue shopping and track your orders.</p>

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
              aria-describedby={errors.email ? "email-error" : undefined}
            />
            {errors.email && (
              <span className="field__error" id="email-error">
                {errors.email}
              </span>
            )}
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
                aria-describedby={errors.password ? "password-error" : undefined}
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
            {errors.password && (
              <span className="field__error" id="password-error">
                {errors.password}
              </span>
            )}
          </label>

          <div className="login__row">
            <label className="check">
              <input type="checkbox" name="remember" checked={form.remember} onChange={handleChange} />
              <span className="check__box" />
              <span>Remember me</span>
            </label>
            <Link to="/forgot-password" className="login__link">
              Forgot password?
            </Link>
          </div>

          <button type="submit" className="btn btn--solid" disabled={loading}>
            {loading ? "Signing in..." : "Sign in"}
          </button>

          <div className="login__divider">
            <span>or</span>
          </div>

          <button
            type="button"
            className="btn btn--outline"
            onClick={handleGoogle}
            disabled={googleLoading}
          >
            {googleLoading ? "Signing in..." : "Continue with Google"}
          </button>

          <p className="login__foot">
            New to MENZO? <Link to="/register" className="login__link">Create an account</Link>
          </p>
        </form>
      </section>
    </main>
  );
}
