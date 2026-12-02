import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import AuthLayout, { AuthFooter } from "../../layouts/AuthLayout";
import PasswordField, { PasswordStrength } from "../../components/PasswordField";
import { getRules } from "../../utils/passwordRules";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export default function ResetPassword() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (!getRules(form.password).every((r) => r.ok))
      next.password = "Password does not meet the requirements.";
    if (form.confirm !== form.password) next.confirm = "Passwords do not match.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setServerError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, password: form.password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.error?.message || "This link is invalid or has expired.");
        return;
      }
      setDone(true);
      setTimeout(() => navigate("/login"), 1800);
    } catch {
      setServerError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout heroTitle="Dress with intent." heroText="Shirts and pants made to be worn, repeated and remembered.">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <Link to="/login" className="auth__back">← Back to sign in</Link>
        <span className="login__logo">MENZO</span>
        <h1>Create new password</h1>
        <p className="login__sub">
          Choose a strong password with at least 8 characters to secure your MENZO account.
        </p>

        {serverError && (
          <div className="login__alert" role="alert">
            {serverError}{" "}
            <Link to="/forgot-password" className="login__link">Request a new link</Link>
          </div>
        )}
        {done && (
          <div className="auth__success" role="status">
            Password updated. Taking you to sign in...
          </div>
        )}

        <PasswordField
          id="password"
          label="New password"
          value={form.password}
          onChange={handleChange}
          error={errors.password}
          autoComplete="new-password"
          showRequired
        />

        <PasswordStrength password={form.password} />

        <PasswordField
          id="confirm"
          label="Confirm password"
          value={form.confirm}
          onChange={handleChange}
          error={errors.confirm}
          autoComplete="new-password"
          showRequired
        />

        <button type="submit" className="btn btn--solid" disabled={loading || done}>
          {loading ? "Updating..." : "Update password"}
        </button>

        <p className="login__foot">
          Remembered your password? <Link to="/login" className="login__link">Sign in</Link>
        </p>

        <AuthFooter />
      </form>
    </AuthLayout>
  );
}
