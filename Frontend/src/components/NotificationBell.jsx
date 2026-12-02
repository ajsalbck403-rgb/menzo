import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import "../pages/Account/Notifications.css";

const POLL_MS = 60 * 1000;

function timeAgo(date) {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days > 1 ? "s" : ""} ago`;
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const wrapRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await api("/api/notifications");
      setItems(data.notifications);
      setUnread(data.unreadCount);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load once, then check for new messages every minute
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Refresh whenever the panel is opened
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;

    const onClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);

    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = async (item) => {
    if (item.isRead) return;
    setItems((list) => list.map((n) => (n._id === item._id ? { ...n, isRead: true } : n)));
    setUnread((c) => Math.max(0, c - 1));
    try {
      await api(`/api/notifications/${item._id}/read`, { method: "PATCH" });
    } catch {
      load(); // put things back in sync if it failed
    }
  };

  const markAllRead = async () => {
    setItems((list) => list.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
    try {
      await api("/api/notifications/read-all", { method: "PATCH" });
    } catch {
      load();
    }
  };

  return (
    <div className="notif" ref={wrapRef}>
      <button
        type="button"
        className="notif__btn"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && <span className="notif__badge">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div className="notif__panel" role="dialog" aria-label="Notifications">
          <div className="notif__head">
            <h2>Notifications</h2>
            <button type="button" className="notif__all" onClick={markAllRead} disabled={unread === 0}>
              Mark all as read
            </button>
          </div>

          {loading ? (
            <p className="notif__empty">Loading...</p>
          ) : error && items.length === 0 ? (
            <p className="notif__empty">{error}</p>
          ) : items.length === 0 ? (
            <p className="notif__empty">You're all caught up. No messages yet.</p>
          ) : (
            <ul className="notif__list">
              {items.map((n) => (
                <li key={n._id}>
                  <button
                    type="button"
                    className={`notif__item ${n.isRead ? "" : "is-unread"}`}
                    onClick={() => markRead(n)}
                  >
                    <p className="notif__title">{n.title}</p>
                    <p className="notif__msg">{n.message}</p>
                    <p className="notif__time">{timeAgo(n.createdAt)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
