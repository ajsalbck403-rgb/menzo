import { useState } from "react";
import { getRules } from "../utils/passwordRules";

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  autoComplete,
  showRequired = false,
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="field">
      <div className="field__head">
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
        {showRequired && <span className="field__req">Required</span>}
      </div>

      <div className="field__password">
        <input
          id={id}
          name={id}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder="••••••••"
          value={value}
          onChange={onChange}
          aria-invalid={!!error}
        />
        <button
          type="button"
          className="field__toggle"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? (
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

      {error ? (
        <span className="field__error">{error}</span>
      ) : (
        hint && <span className="field__hint">{hint}</span>
      )}
    </div>
  );
}

export function PasswordStrength({ password }) {
  const rules = getRules(password);
  const score = rules.filter((r) => r.ok).length + (password.length >= 12 ? 1 : 0);
  const label = ["Enter a password", "Weak", "Fair", "Good", "Strong"][score];

  return (
    <div className="strength">
      <div className="strength__head">
        <span className="field__label">Password strength</span>
        <span className="field__req">{label}</span>
      </div>
      <div className="strength__bars" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`strength__bar ${score >= n ? "on" : ""}`} />
        ))}
      </div>
      <ul className="rules">
        {rules.map((r) => (
          <li key={r.label} className={r.ok ? "ok" : ""}>
            <span aria-hidden="true">{r.ok ? "✓" : "–"}</span>
            {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
