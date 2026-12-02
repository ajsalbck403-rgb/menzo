import { useState } from "react";
import { Link } from "react-router";
import AuthLayout, { AuthFooter } from "../../layouts/AuthLayout";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error?.message || "Could not send the reset link. Try again.");
        return;
      }
      setSentTo(email.trim());
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout heroTitle="Dress with intent." heroText="Shirts and pants made to be worn, repeated and remembered.">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <Link to="/login" className="auth__back">← Back to sign in</Link>
        <span className="login__logo">MENZO</span>
        <h1>Reset password</h1>
        <p className="login__sub">
          Enter the email address associated with your MENZO profile. We will send a secure link to
          reset your password.
        </p>

        {sentTo && (
          <div className="auth__success" role="status">
            If an account exists for {sentTo}, a reset link is on its way. Check your inbox. The
            link works for 15 minutes.
          </div>
        )}

        <div className="field">
          <div className="field__head">
            <label className="field__label" htmlFor="email">Email address</label>
            <span className="field__req">Required</span>
          </div>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError("");
            }}
            aria-invalid={!!error}
          />
          {error && <span className="field__error">{error}</span>}
        </div>

        <button type="submit" className="btn btn--solid" disabled={loading}>
          {loading ? "Sending..." : sentTo ? "Send again" : "Send reset link"}
        </button>

        <p className="login__foot">
          Remembered your password? <Link to="/login" className="login__link">Sign in</Link>
        </p>

        <AuthFooter />
      </form>
    </AuthLayout>
  );
}
