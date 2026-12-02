import { useCallback, useEffect, useRef, useState } from "react";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { adminApi } from "../../services/adminApi";
import "./AdminCustomers.css";

const PAGE_SIZE = 10;

function initials(name) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?"
  );
}

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function statusOf(customer) {
  if (customer.isBlocked) return { key: "blocked", label: "Blocked" };
  if (!customer.isVerified) return { key: "unverified", label: "Unverified" };
  return { key: "active", label: "Active" };
}

function ConfirmDialog({ customer, busy, onCancel, onConfirm }) {
  const blocking = !customer.isBlocked;
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div className="cust-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="cust-dialog" role="dialog" aria-modal="true" aria-labelledby="cust-dialog-title">
        <h2 id="cust-dialog-title">{blocking ? "Block this customer?" : "Unblock this customer?"}</h2>
        <p className="cust-dialog__who">
          <strong>{customer.name}</strong>
          <span>{customer.email}</span>
        </p>
        <p className="cust-dialog__text">
          {blocking
            ? "They will not be able to sign in or use their account until you unblock them. Anyone signed in right now loses access immediately."
            : "They will be able to sign in and use their account again."}
        </p>
        <div className="cust-dialog__actions">
          <button
            type="button"
            ref={cancelRef}
            className="cust-btn"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`cust-btn ${blocking ? "cust-btn--danger-solid" : "cust-btn--solid"}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Please wait..." : blocking ? "Block customer" : "Unblock customer"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminCustomers() {
  const { admin, error } = useAdmin();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [counts, setCounts] = useState({ all: 0, active: 0, unverified: 0, blocked: 0 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [confirming, setConfirming] = useState(null);
  const [acting, setActing] = useState(false);
  const requestId = useRef(0);

  // Wait until the admin stops typing before searching
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (search) params.set("search", search);
    if (status) params.set("status", status);

    try {
      const data = await adminApi(`/customers?${params}`);
      if (current !== requestId.current) return; // a newer request replaced this one
      setItems(data.items);
      setTotal(data.total);
      setPages(data.pages);
      setCounts(data.counts);
      setLoadError("");
    } catch (err) {
      if (current === requestId.current) setLoadError(err.message);
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    load();
  }, [load]);

  const closeDialog = useCallback(() => setConfirming(null), []);

  if (error) {
    return (
      <main className="adm-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!admin) {
    return (
      <main className="adm-state">
        <p>Loading...</p>
      </main>
    );
  }

  const handleClear = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const handleConfirm = async () => {
    if (!confirming) return;
    setActing(true);
    setActionError("");
    try {
      await adminApi(`/customers/${confirming.id}/block`, {
        method: "PATCH",
        body: { isBlocked: !confirming.isBlocked },
      });
      setConfirming(null);
      await load();
    } catch (err) {
      setConfirming(null);
      setActionError(err.message);
    } finally {
      setActing(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  // Up to 5 page numbers around the current page
  const windowEnd = Math.min(pages, Math.max(1, page - 2) + 4);
  const windowStart = Math.max(1, windowEnd - 4);
  const pageNumbers = [];
  for (let n = windowStart; n <= windowEnd; n += 1) pageNumbers.push(n);

  const filtering = Boolean(search || status);

  return (
    <AdminLayout admin={admin}>
      <div className="adm-head">
        <div>
          <h1>Customers</h1>
          <p>
            {counts.all} registered · {counts.active} active · {counts.unverified} unverified ·{" "}
            {counts.blocked} blocked
          </p>
        </div>
      </div>

      <div className="cust-filters">
        <div className="cust-search">
          <input
            type="text"
            placeholder="Search by name, email or phone"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && handleClear()}
            aria-label="Search customers"
          />
          {searchInput && (
            <button
              type="button"
              className="cust-search__clear"
              onClick={handleClear}
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        <select
          className="cust-select"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All status</option>
          <option value="active">Active</option>
          <option value="unverified">Unverified</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      {search && !loading && (
        <p className="cust-result-note" role="status">
          {total} {total === 1 ? "result" : "results"} for “{search}”
        </p>
      )}

      {(loadError || actionError) && (
        <p className="cust-notice" role="alert">{loadError || actionError}</p>
      )}

      <section className="cust-card">
        <div className="cust-table-wrap">
          <table className="cust-table">
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col">Phone</th>
                <th scope="col">Joined</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="cust-table__msg">Loading customers...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="cust-table__msg">
                    {filtering
                      ? "No customers match your search."
                      : "No customers yet. They appear here after they sign up."}
                  </td>
                </tr>
              ) : (
                items.map((c) => {
                  const st = statusOf(c);
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="cust-person">
                          <span className="cust-avatar" aria-hidden="true">{initials(c.name)}</span>
                          <div>
                            <p className="cust-person__name">
                              {c.name}
                              {c.signedUpWithGoogle && <span className="cust-tag">Google</span>}
                            </p>
                            <p className="cust-person__email">{c.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>{c.phone || "—"}</td>
                      <td>{formatDate(c.createdAt)}</td>
                      <td>
                        <span className={`cust-pill cust-pill--${st.key}`}>{st.label}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`cust-btn cust-btn--small ${c.isBlocked ? "" : "cust-btn--danger"}`}
                          onClick={() => setConfirming(c)}
                        >
                          {c.isBlocked ? "Unblock" : "Block"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="cust-pager">
          <p className="cust-pager__info">
            Showing {from}–{to} of {total}
          </p>
          <div className="cust-pager__btns">
            <button
              type="button"
              className="cust-btn cust-btn--small"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            {pageNumbers.map((n) => (
              <button
                key={n}
                type="button"
                className={`cust-btn cust-btn--small cust-btn--page ${n === page ? "is-current" : ""}`}
                aria-current={n === page ? "page" : undefined}
                onClick={() => setPage(n)}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              className="cust-btn cust-btn--small"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {confirming && (
        <ConfirmDialog
          customer={confirming}
          busy={acting}
          onCancel={closeDialog}
          onConfirm={handleConfirm}
        />
      )}
    </AdminLayout>
  );
}
