import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import AuthLayout from "../../layouts/AuthLayout";
import "./GoogleConfirm.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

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

export default function GoogleConfirm() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const ticket = state?.ticket;
  const profile = state?.profile;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [imageFailed, setImageFailed] = useState(false);

  // Opened directly or refreshed: there is no Google account to confirm
  if (!ticket || !profile) return <Navigate to="/login" replace />;

  const firstName = profile.name.split(" ")[0] || "you";

  const handleContinue = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/google/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ticket }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error?.message || "Google sign-in failed. Try again.");
        return;
      }
      navigate("/profile", { replace: true });
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout heroTitle="Dress with intent." heroText="Shirts and pants made to be worn, repeated and remembered.">
      <div className="gconf">
        <span className="login__logo">MENZO</span>

        <span className="gconf__tag">
          <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Federated authentication
        </span>

        <h1>Continue with Google</h1>
        <p className="login__sub">Confirm this account to continue to your MENZO wardrobe.</p>

        {error && (
          <div className="login__alert" role="alert">
            {error}
          </div>
        )}

        <div className="gconf__account">
          {profile.picture && !imageFailed ? (
            <img
              className="gconf__avatar"
              src={profile.picture}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <span className="gconf__avatar gconf__avatar--text">{initials(profile.name)}</span>
          )}
          <div>
            <p className="gconf__name">{profile.name}</p>
            <p className="gconf__email">{profile.email}</p>
          </div>
        </div>

        <p className="gconf__note">
          To continue, Google shares your name, email address and profile photo with MENZO.
        </p>

        <button type="button" className="btn btn--solid" onClick={handleContinue} disabled={loading}>
          {loading ? "Signing in..." : `Continue as ${firstName} →`}
        </button>

        <button
          type="button"
          className="btn btn--outline gconf__cancel"
          onClick={() => navigate("/login")}
          disabled={loading}
        >
          Cancel and return to standard login
        </button>

        <p className="login__foot">
          New to MENZO? <Link to="/register" className="login__link">Create an account</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
