import { useState } from "react";
import { Link, useNavigate } from "react-router";
import AccountLayout from "../../layouts/AccountLayout";
import ChangeEmail from "./ChangeEmail";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";

const PHONE_RE = /^\+?[0-9][0-9\s-]{8,14}$/;

function splitName(name) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { firstName: first, lastName: rest.join(" ") };
}

export default function EditProfile() {
  const { user, setUser, error } = useUser();

  if (error) {
    return (
      <main className="acc-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="acc-state">
        <p>Loading...</p>
      </main>
    );
  }

  // The form only mounts once the user is loaded, so it starts with real values
  return <EditForm user={user} setUser={setUser} />;
}

function EditForm({ user, setUser }) {
  const navigate = useNavigate();
  const { firstName, lastName } = splitName(user.name);

  const [form, setForm] = useState({
    firstName,
    lastName,
    phone: user.phone || "",
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (!form.firstName.trim()) next.firstName = "Enter your first name.";
    if (form.phone.trim() && !PHONE_RE.test(form.phone.trim()))
      next.phone = "Enter a valid mobile number.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError("");
    try {
      const data = await api("/api/users/me", {
        method: "PATCH",
        body: {
          name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
          phone: form.phone.trim(),
        },
      });
      setUser(data.user);
      navigate("/profile", { state: { saved: true } });
    } catch (err) {
      setServerError(err.message);
      setSaving(false);
    }
  };

  return (
    <AccountLayout user={user} crumb="Edit profile">
      <div className="acc-page-head">
        <div>
          <p className="acc-eyebrow">Atelier account</p>
          <h1>Edit details</h1>
          <p className="acc-muted acc-page-head__sub">
            Update your name and mobile number.
          </p>
        </div>
      </div>

      <section className="acc-card">
        <form className="acc-form-grid" onSubmit={handleSave} noValidate>
          {serverError && (
            <p className="acc-notice acc-notice--err acc-span2" role="alert">{serverError}</p>
          )}

          <div className="acc-field">
            <label htmlFor="firstName">First name</label>
            <input
              id="firstName"
              name="firstName"
              value={form.firstName}
              onChange={handleChange}
              aria-invalid={!!errors.firstName}
            />
            {errors.firstName && <span className="acc-err">{errors.firstName}</span>}
          </div>

          <div className="acc-field">
            <label htmlFor="lastName">Last name</label>
            <input id="lastName" name="lastName" value={form.lastName} onChange={handleChange} />
          </div>

          <div className="acc-field">
            <label htmlFor="email">
              Email address {user.isVerified && <em className="acc-verified">✓ Verified</em>}
            </label>
            <input id="email" value={user.email} disabled />
            <ChangeEmail onChanged={setUser} />
          </div>

          <div className="acc-field">
            <label htmlFor="phone">Mobile number</label>
            <input
              id="phone"
              name="phone"
              inputMode="tel"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={handleChange}
              aria-invalid={!!errors.phone}
            />
            {errors.phone && <span className="acc-err">{errors.phone}</span>}
          </div>

          <div className="acc-actions acc-span2">
            <button type="submit" className="acc-btn acc-btn--solid" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </button>
            <Link to="/profile" className="acc-btn acc-btn--ghost">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </AccountLayout>
  );
}
