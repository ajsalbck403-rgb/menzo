import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { adminApi } from "../../services/adminApi";
import "./AdminUI.css";
import "./AdminProducts.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const PAGE_SIZE = 8;
const LOW_STOCK = 10;

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function stockInfo(stock) {
  if (stock <= 0) return { label: "Out of stock", tone: "bad" };
  if (stock <= LOW_STOCK) return { label: "Low stock", tone: "warn" };
  return { label: "In stock", tone: "ok" };
}

function DeleteDialog({ product, busy, onCancel, onConfirm }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div className="adm-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="adm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-product-title">
        <h2 id="delete-product-title">Delete this product?</h2>
        <p className="adm-modal__who">
          <strong>{product.name}</strong>
        </p>
        <p className="adm-modal__text">
          The product disappears from your list and from the store. It is kept in the database, so
          it is not lost for good.
        </p>
        <div className="adm-modal__actions" style={{ marginTop: 0 }}>
          <button type="button" ref={cancelRef} className="adm-btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="adm-btn adm-btn--danger-solid" onClick={onConfirm} disabled={busy}>
            {busy ? "Deleting..." : "Delete product"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminProducts() {
  const { admin, error } = useAdmin();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [counts, setCounts] = useState({ all: 0, published: 0, unpublished: 0 });
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  // Wait until the admin stops typing before searching
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    adminApi("/categories/options")
      .then((data) => setCategories(data.categories))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (search) params.set("search", search);
    if (category) params.set("category", category);
    if (status) params.set("status", status);

    try {
      const data = await adminApi(`/products?${params}`);
      if (current !== requestId.current) return;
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
  }, [page, search, category, status]);

  useEffect(() => {
    load();
  }, [load]);

  const closeDelete = useCallback(() => setDeleting(null), []);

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

  const handlePublish = async (product) => {
    setActionError("");
    setSuccess("");
    try {
      await adminApi(`/products/${product.id}/publish`, {
        method: "PATCH",
        body: { isPublished: !product.isPublished },
      });
      await load();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    setActionError("");
    try {
      await adminApi(`/products/${deleting.id}`, { method: "DELETE" });
      setDeleting(null);
      setSuccess("Product deleted.");
      if (items.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      setDeleting(null);
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  const windowEnd = Math.min(pages, Math.max(1, page - 2) + 4);
  const windowStart = Math.max(1, windowEnd - 4);
  const pageNumbers = [];
  for (let n = windowStart; n <= windowEnd; n += 1) pageNumbers.push(n);

  const filtering = Boolean(search || category || status);

  return (
    <AdminLayout admin={admin}>
      <div className="adm-head">
        <div>
          <h1>Products</h1>
          <p>
            {counts.all} products · {counts.published} published · {counts.unpublished} unpublished
          </p>
        </div>
        <Link to="/admin/products/new" className="adm-btn adm-btn--solid">
          + Add product
        </Link>
      </div>

      <div className="adm-filters">
        <div className="adm-search">
          <input
            type="text"
            placeholder="Search by product name"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && handleClear()}
            aria-label="Search products"
          />
          {searchInput && (
            <button type="button" className="adm-search__clear" onClick={handleClear} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>

        <select
          className="adm-select"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by category"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          className="adm-select"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All status</option>
          <option value="published">Published</option>
          <option value="unpublished">Unpublished</option>
        </select>
      </div>

      {search && !loading && (
        <p className="adm-result-note" role="status">
          {total} {total === 1 ? "result" : "results"} for “{search}”
        </p>
      )}

      {success && <p className="adm-notice adm-notice--ok" role="status">{success}</p>}
      {(loadError || actionError) && (
        <p className="adm-notice adm-notice--err" role="alert">{loadError || actionError}</p>
      )}

      <section className="adm-card">
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Category</th>
                <th scope="col">Price</th>
                <th scope="col">Stock</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="adm-table__msg">Loading products...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="adm-table__msg">
                    {filtering ? "No products match your filters." : "No products yet. Add your first product."}
                  </td>
                </tr>
              ) : (
                items.map((p) => {
                  const stock = stockInfo(p.stock);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="adm-product">
                          {p.images[0] ? (
                            <img className="adm-thumb" src={`${API_URL}${p.images[0]}`} alt="" />
                          ) : (
                            <span className="adm-thumb adm-thumb--empty" />
                          )}
                          <p className="adm-cell-name">{p.name}</p>
                        </div>
                      </td>
                      <td>
                        {p.category ? (
                          <>
                            {p.category.name}
                            {p.category.isDeleted && <span className="adm-cell-sub">Category deleted</span>}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {p.discountPrice ? (
                          <>
                            {rupees(p.discountPrice)}
                            <span className="adm-strike">{rupees(p.price)}</span>
                          </>
                        ) : (
                          rupees(p.price)
                        )}
                      </td>
                      <td>
                        <p className="adm-stock-num">{p.stock}</p>
                        <span className={`adm-pill adm-pill--${stock.tone}`}>{stock.label}</span>
                      </td>
                      <td>
                        <span className={`adm-pill adm-pill--${p.isPublished ? "ok" : "muted"}`}>
                          {p.isPublished ? "Published" : "Unpublished"}
                        </span>
                      </td>
                      <td>
                        <div className="adm-row-actions">
                          <Link to={`/admin/products/${p.id}/edit`} className="adm-btn adm-btn--small">
                            Edit
                          </Link>
                          <button type="button" className="adm-btn adm-btn--small" onClick={() => handlePublish(p)}>
                            {p.isPublished ? "Unpublish" : "Publish"}
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn--small adm-btn--danger"
                            onClick={() => setDeleting(p)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="adm-pager">
          <p className="adm-pager__info">
            Showing {from}–{to} of {total}
          </p>
          <div className="adm-pager__btns">
            <button type="button" className="adm-btn adm-btn--small" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            {pageNumbers.map((n) => (
              <button
                key={n}
                type="button"
                className={`adm-btn adm-btn--small adm-btn--page ${n === page ? "is-current" : ""}`}
                aria-current={n === page ? "page" : undefined}
                onClick={() => setPage(n)}
              >
                {n}
              </button>
            ))}
            <button type="button" className="adm-btn adm-btn--small" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </div>
      </section>

      {deleting && (
        <DeleteDialog product={deleting} busy={busy} onCancel={closeDelete} onConfirm={handleDelete} />
      )}
    </AdminLayout>
  );
}
