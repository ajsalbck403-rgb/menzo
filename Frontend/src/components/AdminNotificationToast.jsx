import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { adminApi } from "../services/adminApi";
import "../pages/Admin/AdminNotificationToast.css";

const POLL_MS = 30 * 1000;

export default function AdminNotificationToast() {
  const navigate = useNavigate();
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let active = true;
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const data = await adminApi("/notifications");
        if (!active) return;
        const latest = (data.notifications || []).find((item) => !item.isRead);
        if (!latest) return;
        setToast(latest);
        await adminApi("/notifications/read-all", { method: "PATCH" });
      } catch {
        // The toast is a convenience; page content remains available if polling fails.
      } finally {
        polling = false;
      }
    };

    poll();
    const timer = window.setInterval(poll, POLL_MS);
    const onFocus = () => { if (document.visibilityState === "visible") poll(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onFocus); };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  return <div className="adm-toast" role="status" aria-live="polite">
    <div><strong>{toast.title}</strong><p>{toast.message}</p></div>
    <button type="button" aria-label="Dismiss message" onClick={() => setToast(null)}>×</button>
    {toast.href && <button type="button" className="adm-toast__action" onClick={() => { setToast(null); navigate(toast.href); }}>View details</button>}
  </div>;
}
