import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../services/api";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SECONDS = 60;

const EMPTY_FORM = { newEmail: "", password: "" };

export default function ChangeEmail({ onChanged }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState("form"); // "form" -> "otp"
  const [form, setForm] = useState(EMPTY_FORM);
  const [otp, setOtp] = useState("");
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [info, setInfo] = useState("");
  const [saving, setSaving] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [done, setDone] = useState(false);

  const close = () => {
    setOpen(false);
    setStep("form");
    setForm(EMPTY_FORM);
    setOtp("");
    setErrors({});
    setServerError("");
    setInfo("");
    setSeconds(0);
  };

  // Resend countdown
  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  // Escape closes the dialog
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const sendCode = async () => {
    await api("/api/users/email-change/request", {
      method: "POST",
      body: { newEmail: form.newEmail.trim(), password: form.password },
    });
    setSeconds(RESEND_SECONDS);
  };

  const handleRequest = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const next = {};
    if (!EMAIL_RE.test(form.newEmail.trim())) next.newEmail = "Enter a valid email address.";
    if (!form.password) next.password = "Enter your current password.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setServerError("");
    try {
      await sendCode();
      setStep("otp");
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResend = async () => {
    if (seconds > 0) return;
    setServerError("");
    setInfo("");
    try {
      await sendCode();
      setInfo("A new code has been sent.");
    } catch (err) {
      setServerError(err.message);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!/^\d{6}$/.test(otp)) {
      setServerError("Enter the 6-digit code.");
      return;
    }
    setSaving(true);
    setServerError("");
    try {
      const data = await api("/api/users/email-change/verify", {
        method: "POST",
        body: { otp },
      });
      onChanged(data.user);
      close();
      setDone(true);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="acc-link-btn"
        style={{ alignSelf: "flex-start" }}
        onClick={() => {
          setDone(false);
          setOpen(true);
        }}
      >
        Change email
      </button>

      {done && !open && (
        <p className="acc-notice acc-notice--ok" role="status">
          Your email address has been updated.
        </p>
      )}

      {open &&
        createPortal(
          <div className="acc" style={{ minHeight: 0, display: "block", background: "transparent" }}>
        <div className="acc-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="acc-modal" role="dialog" aria-modal="true" aria-labelledby="email-title">
            <div className="acc-modal__head">
              <h2 id="email-title">{step === "form" ? "Change email" : "Verify new email"}</h2>
              <button type="button" className="acc-icon-btn" onClick={close} aria-label="Close">
                ✕
              </button>
            </div>

            {serverError && (
              <p className="acc-notice acc-notice--err" role="alert">{serverError}</p>
            )}
            {info && <p className="acc-notice acc-notice--ok" role="status">{info}</p>}

            {step === "form" ? (
              <form className="acc-form-grid" onSubmit={handleRequest} noValidate>
                <p className="acc-muted acc-span2">
                  We will send a 6-digit code to your new email address. Your email only changes
                  after you enter it.
                </p>

                <div className="acc-field acc-span2">
                  <label htmlFor="newEmail">New email address</label>
                  <input
                    id="newEmail"
                    name="newEmail"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={form.newEmail}
                    onChange={handleChange}
                    aria-invalid={!!errors.newEmail}
                  />
                  {errors.newEmail && <span className="acc-err">{errors.newEmail}</span>}
                </div>

                <div className="acc-field acc-span2">
                  <label htmlFor="emailPassword">Current password</label>
                  <input
                    id="emailPassword"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={form.password}
                    onChange={handleChange}
                    aria-invalid={!!errors.password}
                  />
                  {errors.password && <span className="acc-err">{errors.password}</span>}
                </div>

                <div className="acc-actions acc-span2">
                  <button type="submit" className="acc-btn acc-btn--solid" disabled={saving}>
                    {saving ? "Sending..." : "Send code"}
                  </button>
                  <button type="button" className="acc-btn acc-btn--ghost" onClick={close}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <form className="acc-form-grid" onSubmit={handleVerify} noValidate>
                <p className="acc-muted acc-span2">
                  Enter the 6-digit code we sent to {form.newEmail.trim()}. It expires in 10
                  minutes.
                </p>

                <div className="acc-field acc-span2">
                  <label htmlFor="emailOtp">Verification code</label>
                  <input
                    id="emailOtp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    value={otp}
                    onChange={(e) => {
                      setOtp(e.target.value.replace(/\D/g, ""));
                      setServerError("");
                    }}
                  />
                </div>

                <p className="acc-muted acc-span2">
                  Didn't get the code?{" "}
                  {seconds > 0 ? (
                    <strong>Resend in 00:{String(seconds).padStart(2, "0")}</strong>
                  ) : (
                    <button type="button" className="acc-link-btn" onClick={handleResend}>
                      Resend code
                    </button>
                  )}
                </p>

                <div className="acc-actions acc-span2">
                  <button type="submit" className="acc-btn acc-btn--solid" disabled={saving}>
                    {saving ? "Verifying..." : "Verify & update"}
                  </button>
                  <button
                    type="button"
                    className="acc-btn acc-btn--ghost"
                    onClick={() => {
                      setStep("form");
                      setOtp("");
                      setServerError("");
                      setInfo("");
                    }}
                  >
                    Back
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
          </div>,
          document.body
        )}
    </>
  );
}
