import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import AuthLayout from "../../layouts/AuthLayout";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

export default function VerifyOtp() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const email = state?.email;

  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(""));
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const inputs = useRef([]);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  useEffect(() => {
    inputs.current[0]?.focus();
  }, []);

  // Opened directly without an email (e.g. page refresh): send back to login
  if (!email) return <Navigate to="/login" replace />;

  const setDigit = (index, value) => {
    setDigits((d) => d.map((x, i) => (i === index ? value : x)));
  };

  const handleChange = (index, value) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    setDigit(index, digit);
    setError("");
    setInfo("");
    if (digit && index < OTP_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      setDigit(index - 1, "");
      inputs.current[index - 1]?.focus();
    }
    if (e.key === "ArrowLeft" && index > 0) inputs.current[index - 1]?.focus();
    if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  const handlePaste = (e) => {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!text) return;
    e.preventDefault();
    setDigits(Array.from({ length: OTP_LENGTH }, (_, i) => text[i] || ""));
    inputs.current[Math.min(text.length, OTP_LENGTH - 1)]?.focus();
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    const otp = digits.join("");
    if (otp.length < OTP_LENGTH) {
      setError("Enter the 6-digit code.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error?.message || "That code is not correct. Try again.");
        return;
      }
      navigate("/", { replace: true });
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (seconds > 0) return;
    setError("");
    setInfo("");
    try {
      const res = await fetch(`${API_URL}/api/auth/resend-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error?.message || "Could not send a new code. Try again.");
        return;
      }
      setDigits(Array(OTP_LENGTH).fill(""));
      setSeconds(RESEND_SECONDS);
      setInfo("A new code has been sent.");
      inputs.current[0]?.focus();
    } catch {
      setError("Could not connect to the server.");
    }
  };

  const timer = `00:${String(seconds).padStart(2, "0")}`;

  return (
    <AuthLayout heroTitle="Almost there." heroText="One quick step to keep your account secure.">
      <form className="auth-form" onSubmit={handleVerify} noValidate>
        <span className="login__logo">MENZO</span>
        <button type="button" className="auth__back auth__back--tight" onClick={() => navigate(-1)}>
          ← Back
        </button>
        <h1>Verify your email</h1>
        <p className="login__sub">
          Enter the 6-digit code we sent to {email}
        </p>

        <div className={`otp ${error ? "otp--error" : ""}`} onPaste={handlePaste}>
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => (inputs.current[i] = el)}
              type="text"
              inputMode="numeric"
              autoComplete={i === 0 ? "one-time-code" : "off"}
              maxLength={1}
              value={d}
              onChange={(e) => handleChange(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              aria-label={`Digit ${i + 1}`}
            />
          ))}
        </div>

        {error && <span className="field__error auth__msg">{error}</span>}
        {info && <span className="auth__success-text auth__msg">{info}</span>}

        <p className="auth__resend">
          Didn't get the code?{" "}
          {seconds > 0 ? (
            <strong>Resend in {timer}</strong>
          ) : (
            <button type="button" className="login__link auth__link-btn" onClick={handleResend}>
              Resend code
            </button>
          )}
        </p>

        <button type="submit" className="btn btn--solid" disabled={loading}>
          {loading ? "Verifying..." : "Verify & continue"}
        </button>
      </form>
    </AuthLayout>
  );
}
