import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { adminApi } from "../../services/adminApi";
import "./AdminUI.css";


const PAGE_SIZE = 10;
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}\s&'-]*$/u;

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ---------- Add / edit dialog ---------- */
function CategoryModal({ category, onClose, onSaved }) {
  const editing = Boolean(category);
  const [name, setName] = useState(category?.name || "");
  const [description, setDescription] = useState(category?.description || "");
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const validate = () => {
    const next = {};
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length < 2) next.name = "Enter at least 2 characters.";
    else if (clean.length > 40) next.name = "Name can be up to 40 characters.";
    else if (!NAME_RE.test(clean)) next.name = "Use letters, numbers, spaces, & ' - only.";
    if (description.trim().length > 200) next.description = "Description can be up to 200 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError("");
    try {
      await adminApi(editing ? `/categories/${category.id}` : "/categories", {
        method: editing ? "PATCH" : "POST",
        body: { name: name.trim(), description: description.trim() },
      });
      onSaved(editing ? "Category updated." : "Category added.");
    } catch (err) {
      setServerError(err.message);
      setSaving(false);
    }
  };

  return (
    <div className="adm-overlay" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <div className="adm-modal" role="dialog" aria-modal="true" aria-labelledby="category-title">
        <h2 id="category-title">{editing ? "Edit category" : "Add category"}</h2>

        {serverError && (
          <p className="adm-notice adm-notice--err" role="alert">{serverError}</p>
        )}

        <form className="adm-form" onSubmit={handleSubmit} noValidate>
          <div className="adm-field">
            <label htmlFor="category-name">Name</label>
            <input
              id="category-name"
              ref={nameRef}
              value={name}
              maxLength={40}
              onChange={(e) => {
                setName(e.target.value);
                setErrors((er) => ({ ...er, name: "" }));
                setServerError("");
              }}
              aria-invalid={!!errors.name}
            />
            {errors.name && <span className="adm-err">{errors.name}</span>}
          </div>

          <div className="adm-field">
            <label htmlFor="category-description">Description (optional)</label>
            <textarea
              id="category-description"
              rows={3}
              maxLength={200}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setErrors((er) => ({ ...er, description: "" }));
              }}
              aria-invalid={!!errors.description}
            />
            <span className="adm-field__hint">{description.length}/200</span>
            {errors.description && <span className="adm-err">{errors.description}</span>}
          </div>

          <div className="adm-modal__actions">
            <button type="button" className="adm-btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="adm-btn adm-btn--solid" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save changes" : "Add category"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---------- Delete confirmation ---------- */
function DeleteDialog({ category, busy, onCancel, onConfirm }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div className="adm-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="adm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
        <h2 id="delete-title">Delete this category?</h2>
        <p className="adm-modal__who">
          <strong>{category.name}</strong>
        </p>
        <p className="adm-modal__text">
          The category is removed from your list. Products in it are hidden from customers until
          you move them to another category.
        </p>
        <div className="adm-modal__actions" style={{ marginTop: 0 }}>
          <button type="button" ref={cancelRef} className="adm-btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="adm-btn adm-btn--danger-solid" onClick={onConfirm} disabled={busy}>
            {busy ? "Deleting..." : "Delete category"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminCategories({ showDeleted = false }) {
  const { admin, error } = useAdmin();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [overall, setOverall] = useState(0);
  const [deletedTotal, setDeletedTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState(null); // null = closed, {} = add, category = edit
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [restoringId, setRestoringId] = useState("");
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
    if (showDeleted) params.set("includeDeleted", "1");

    try {
      const data = await adminApi(`/categories?${params}`);
      if (current !== requestId.current) return;
      setItems(data.items);
      setTotal(data.total);
      setPages(data.pages);
      setOverall(data.counts.all);
      setDeletedTotal(data.counts.deleted || 0);
      setLoadError("");
    } catch (err) {
      if (current === requestId.current) setLoadError(err.message);
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [page, search, showDeleted]);

  useEffect(() => {
    load();
  }, [load]);

  const closeModal = useCallback(() => setEditing(null), []);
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

  const handleSaved = async (message) => {
    setEditing(null);
    setSuccess(message);
    setActionError("");
    setPage(1); // newest categories are listed first, so go back to the top
    await load();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    setActionError("");
    setSuccess("");
    try {
      await adminApi(`/categories/${deleting.id}`, { method: "DELETE" });
      setDeleting(null);
      setSuccess("Category deleted.");
      if (items.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      setDeleting(null);
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (category) => {
    setRestoringId(category.id);
    setActionError("");
    setSuccess("");
    try {
      await adminApi(`/categories/${category.id}/restore`, { method: "PATCH" });
      setSuccess("Category restored and available again.");
      if (items.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setRestoringId("");
    }
  };

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  const windowEnd = Math.min(pages, Math.max(1, page - 2) + 4);
  const windowStart = Math.max(1, windowEnd - 4);
  const pageNumbers = [];
  for (let n = windowStart; n <= windowEnd; n += 1) pageNumbers.push(n);

  return (
    <AdminLayout admin={admin}>
      <div className="adm-head">
        <div>
          <h1>{showDeleted ? "Deleted categories" : "Categories"}</h1>
          <p>{showDeleted ? `${deletedTotal} deleted ${deletedTotal === 1 ? "category" : "categories"}` : `${overall} ${overall === 1 ? "category" : "categories"}`}</p>
        </div>
        <div className="adm-head__actions">
          {showDeleted ? <Link className="adm-btn" to="/admin/categories">← Back to categories</Link> : <>
            <Link className="adm-btn" to="/admin/categories/deleted" onClick={() => setPage(1)}>View deleted ({deletedTotal})</Link>
            <button type="button" className="adm-btn adm-btn--solid" onClick={() => setEditing({})}>+ Add category</button>
          </>}
        </div>
      </div>

      <div className="adm-filters">
        <div className="adm-search">
          <input
            type="text"
            placeholder="Search categories"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && handleClear()}
            aria-label="Search categories"
          />
          {searchInput && (
            <button type="button" className="adm-search__clear" onClick={handleClear} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>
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
                <th scope="col">Category</th>
                <th scope="col">Description</th>
                <th scope="col">Created</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="adm-table__msg">Loading categories...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="adm-table__msg">
                    {search ? "No categories match your search." : showDeleted ? "There are no deleted categories." : "No categories yet. Add your first category."}
                  </td>
                </tr>
              ) : (
                items.map((c) => (
                  <tr key={c.id}>
                    <td className="adm-cell-name">{c.name}{c.isDeleted && <small className="adm-category-deleted">Deleted</small>}</td>
                    <td className="adm-cell-sub">{c.description || "—"}</td>
                    <td>{formatDate(c.createdAt)}</td>
                    <td>
                      <div className="adm-row-actions">
                        {c.isDeleted ? <button type="button" className="adm-btn adm-btn--small" disabled={restoringId === c.id} onClick={() => handleRestore(c)}>{restoringId === c.id ? "Restoring…" : "Restore"}</button> : <>
                          <button type="button" className="adm-btn adm-btn--small" onClick={() => setEditing(c)}>Edit</button>
                          <button type="button" className="adm-btn adm-btn--small adm-btn--danger" onClick={() => setDeleting(c)}>Delete</button>
                        </>}
                      </div>
                    </td>
                  </tr>
                ))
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

      {editing && (
        <CategoryModal
          category={editing.id ? editing : null}
          onClose={closeModal}
          onSaved={handleSaved}
        />
      )}

      {deleting && (
        <DeleteDialog category={deleting} busy={busy} onCancel={closeDelete} onConfirm={handleDelete} />
      )}
    </AdminLayout>
  );
}
