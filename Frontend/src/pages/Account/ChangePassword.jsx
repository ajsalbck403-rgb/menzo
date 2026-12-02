import { useState } from "react";
import { PasswordStrength } from "../../components/PasswordField";
import { getRules } from "../../utils/passwordRules";
import { api } from "../../services/api";

const EMPTY = { current: "", next: "", confirm: "" };

export default function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const close = () => {
    setOpen(false);
    setForm(EMPTY);
    setErrors({});
    setServerError("");
    setShow(false);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (!form.current) next.current = "Enter your current password.";
    if (!getRules(form.next).every((r) => r.ok))
      next.next = "Password does not meet the requirements.";
    else if (form.next === form.current)
      next.next = "Choose a password different from the current one.";
    if (form.confirm !== form.next) next.confirm = "Passwords do not match.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError("");
    try {
      await api("/api/users/change-password", {
        method: "POST",
        body: { currentPassword: form.current, newPassword: form.next },
      });
      close();
      setDone(true);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const type = show ? "text" : "password";

  return (
    <section className="acc-card">
      <div className="acc-section-head">
        <div>
          <p className="acc-eyebrow">Section 03</p>
          <h2>Security</h2>
        </div>
        {!open && (
          <button
            type="button"
            className="acc-link-btn"
            onClick={() => {
              setDone(false);
              setOpen(true);
            }}
          >
            ✎ Change password
          </button>
        )}
      </div>

      {done && !open && (
        <p className="acc-notice acc-notice--ok" role="status">
          Your password has been updated.
        </p>
      )}

      {!open ? (
        <div className="acc-field" style={{ maxWidth: 420 }}>
          <label>Password</label>
          <p className="acc-value">••••••••••</p>
        </div>
      ) : (
        <form className="acc-form-grid" onSubmit={handleSubmit} noValidate>
          {serverError && (
            <p className="acc-notice acc-notice--err acc-span2" role="alert">
              {serverError}
            </p>
          )}

          <div className="acc-field acc-span2">
            <label htmlFor="current">Current password</label>
            <input
              id="current"
              name="current"
              type={type}
              autoComplete="current-password"
              value={form.current}
              onChange={handleChange}
              aria-invalid={!!errors.current}
            />
            {errors.current && <span className="acc-err">{errors.current}</span>}
          </div>

          <div className="acc-field acc-span2">
            <label htmlFor="next">New password</label>
            <input
              id="next"
              name="next"
              type={type}
              autoComplete="new-password"
              value={form.next}
              onChange={handleChange}
              aria-invalid={!!errors.next}
            />
            {errors.next && <span className="acc-err">{errors.next}</span>}
          </div>

          <div className="acc-span2">
            <PasswordStrength password={form.next} />
          </div>

          <div className="acc-field acc-span2">
            <label htmlFor="confirm">Confirm new password</label>
            <input
              id="confirm"
              name="confirm"
              type={type}
              autoComplete="new-password"
              value={form.confirm}
              onChange={handleChange}
              aria-invalid={!!errors.confirm}
            />
            {errors.confirm && <span className="acc-err">{errors.confirm}</span>}
          </div>

          <label className="acc-check acc-span2">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            <span>Show passwords</span>
          </label>

          <div className="acc-actions acc-span2">
            <button type="submit" className="acc-btn acc-btn--solid" disabled={saving}>
              {saving ? "Updating..." : "Update password"}
            </button>
            <button type="button" className="acc-btn acc-btn--ghost" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
