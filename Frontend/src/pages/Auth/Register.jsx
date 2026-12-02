import { useState } from "react";
import { Link, useNavigate } from "react-router";
import AuthLayout from "../../layouts/AuthLayout";
import PasswordField from "../../components/PasswordField";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{8,14}$/;
// Letters only (any language), plus spaces, dots, apostrophes and hyphens. No digits.
const NAME_RE = /^[\p{L}][\p{L}\p{M}\s.'-]*$/u;
// Fake numbers like 0000000000 or 1111111111 (checks the last 10 digits)
const isFakePhone = (phone) => /^(\d)\1+$/.test(phone.replace(/\D/g, "").slice(-10));

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirm: "",
    agree: false,
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    const name = form.name.trim();
    const email = form.email.trim();

    if (name.length < 2) next.name = "Enter your full name.";
    else if (!NAME_RE.test(name)) next.name = "Name can only contain letters, not numbers.";

    if (!EMAIL_RE.test(email)) next.email = "Enter a valid email address.";
    else if (email.split("@")[0].length < 2)
      next.email = "Email must have at least 2 characters before the @.";

    if (!PHONE_RE.test(form.phone.trim()) || isFakePhone(form.phone))
      next.phone = "Enter a valid mobile number.";
    if (form.password.length < 8 || !/\d/.test(form.password))
      next.password = "Use at least 8 characters with one number.";
    if (form.confirm !== form.password) next.confirm = "Passwords do not match.";
    if (!form.agree) next.agree = "Agree to the Terms of Service and Privacy Policy to continue.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setServerError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.error?.message || "Could not create your account. Try again.");
        return;
      }
      navigate("/verify-otp", { state: { email: form.email.trim() } });
    } catch {
      setServerError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      heroTitle="Start your MENZO wardrobe."
      heroText="Create an account to save your sizes, addresses and wishlist."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <span className="login__logo">MENZO</span>
        <h1>Create account</h1>
        <p className="login__sub">Join MENZO in under a minute.</p>

        {serverError && (
          <div className="login__alert" role="alert">
            {serverError}
          </div>
        )}

        <div className="field">
          <label className="field__label" htmlFor="name">Full name</label>
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Rahul Menon"
            value={form.name}
            onChange={handleChange}
            aria-invalid={!!errors.name}
          />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="email">Email address</label>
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
        </div>

        <div className="field">
          <label className="field__label" htmlFor="phone">Mobile number</label>
          <input
            id="phone"
            name="phone"
            type="text"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            value={form.phone}
            onChange={handleChange}
            aria-invalid={!!errors.phone}
          />
          {errors.phone && <span className="field__error">{errors.phone}</span>}
        </div>

        <PasswordField
          id="password"
          label="Password"
          value={form.password}
          onChange={handleChange}
          error={errors.password}
          hint="At least 8 characters, with one number"
          autoComplete="new-password"
        />

        <PasswordField
          id="confirm"
          label="Confirm password"
          value={form.confirm}
          onChange={handleChange}
          error={errors.confirm}
          hint="Re-enter your password"
          autoComplete="new-password"
        />

        <label className="check auth__agree">
          <input type="checkbox" name="agree" checked={form.agree} onChange={handleChange} />
          <span className="check__box" />
          <span>
            I agree to the{" "}
            <a className="login__link" href="/terms" target="_blank" rel="noreferrer">Terms of Service</a>{" "}
            and{" "}
            <a className="login__link" href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>
          </span>
        </label>
        {errors.agree && <span className="field__error auth__agree-error">{errors.agree}</span>}

        <button type="submit" className="btn btn--solid" disabled={loading}>
          {loading ? "Creating account..." : "Create account"}
        </button>

        <p className="login__foot">
          Already have an account? <Link to="/login" className="login__link">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
