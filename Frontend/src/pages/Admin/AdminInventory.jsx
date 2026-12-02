import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { adminApi } from "../../services/adminApi";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { imageUrl } from "../../utils/shopUtils";
import "./AdminUI.css";
import "./AdminInventory.css";

const LOW_STOCK_LIMIT = 5;
const format = (value) => Number(value || 0).toLocaleString("en-IN");

export default function AdminInventory() {
  const { admin, error } = useAdmin();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [colors, setColors] = useState([]);
  const [summary, setSummary] = useState({ products: 0, lowStock: 0, outOfStock: 0 });
  const [filters, setFilters] = useState({ search: "", category: "", variantStatus: "all", lowStock: false, outOfStock: false, productStatus: "all", size: "", color: "", from: "", to: "" });
  const [delta, setDelta] = useState({});
  const [actionTypes, setActionTypes] = useState({});
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => { if (value && value !== "all") params.set(key, value === true ? "1" : String(value)); });
      const data = await adminApi(`/orders/admin/inventory?${params.toString()}`);
      setProducts(data.products || []);
      setCategories(data.categories || []);
      setColors(data.filterOptions?.colors || []);
      setSummary(data.summary || { products: 0, lowStock: 0, outOfStock: 0 });
      setNotice("");
    } catch (e) {
      setNotice(e.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    if (!admin) return undefined;
    const timer = setTimeout(load, filters.search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [admin, filters.search, load]);

  const updateFilter = (key, value) => setFilters((current) => ({
    ...current,
    [key]: value,
    ...(key === "lowStock" && value ? { outOfStock: false, variantStatus: "all" } : {}),
    ...(key === "outOfStock" && value ? { lowStock: false, variantStatus: "all" } : {}),
    ...(key === "variantStatus" && value !== "all" ? { lowStock: false, outOfStock: false } : {}),
  }));

  const adjust = async (productId, variantId) => {
    const key = `${productId}:${variantId}`;
    const amount = Number(delta[key]);
    if (!Number.isInteger(amount) || amount === 0) {
      setNotice("Enter a non-zero whole number.");
      return;
    }
    try {
      await adminApi(`/orders/admin/inventory/${productId}/adjust`, {
        method: "POST",
        body: { delta: amount, variantId, actionType: actionTypes[key] || "admin", idempotencyKey: crypto.randomUUID(), note: "Admin inventory adjustment" },
      });
      setDelta((current) => ({ ...current, [key]: "" }));
      setNotice("Stock updated.");
      await load();
    } catch (e) { setNotice(e.message); }
  };

  if (error) return <main>{error}</main>;
  if (!admin) return null;

  const rows = products.flatMap((product) => (product.variants || []).map((variant) => ({ product, variant })));

  return (
    <AdminLayout admin={admin}>
      <section className="adm-page adm-inventory">
        <header className="adm-page__head">
          <div><h1>Inventory</h1><p>Track stock, sales, and stock adjustments.</p></div>
          <div className="adm-inventory__head-actions"><Link className="adm-btn" to="/admin/inventory/history">Inventory history</Link><button type="button" className="adm-btn" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></div>
        </header>
        {notice && <p className="adm-inventory__notice" role="status">{notice}</p>}
        <div className="adm-inventory__summary" aria-live="polite">
          <article><span>Matching products</span><strong>{format(summary.products)}</strong></article>
          <article><span>Low stock variants (≤ {LOW_STOCK_LIMIT})</span><strong>{format(summary.lowStock)}</strong></article>
          <article><span>Out of stock variants</span><strong>{format(summary.outOfStock)}</strong></article>
        </div>
        <div className="adm-inventory__filters" aria-label="Inventory filters">
          <label>Product name<input value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Search products…" /></label>
          <label>Category<select value={filters.category} onChange={(event) => updateFilter("category", event.target.value)}><option value="">All categories</option>{categories.map((category) => <option key={category._id} value={category._id}>{category.name}</option>)}</select></label>
          <label>Variant status<select value={filters.variantStatus} onChange={(event) => updateFilter("variantStatus", event.target.value)}><option value="all">All variant statuses</option><option value="in_stock">In stock</option><option value="low_stock">Low stock</option><option value="out_of_stock">Out of stock</option></select></label>
          <label>Product status<select value={filters.productStatus} onChange={(event) => updateFilter("productStatus", event.target.value)}><option value="all">All product statuses</option><option value="published">Published</option><option value="unpublished">Unpublished</option></select></label>
          <label>Variant size<select value={filters.size} onChange={(event) => updateFilter("size", event.target.value)}><option value="">All sizes</option><option value="S">S</option><option value="M">M</option><option value="L">L</option><option value="one-size">One size</option></select></label>
          <label>Variant color<select value={filters.color} onChange={(event) => updateFilter("color", event.target.value)}><option value="">All colors</option>{colors.map((color) => <option key={color} value={color}>{color}</option>)}</select></label>
          <label>Inventory changed from<input type="date" value={filters.from} onChange={(event) => updateFilter("from", event.target.value)} /></label>
          <label>Inventory changed to<input type="date" value={filters.to} onChange={(event) => updateFilter("to", event.target.value)} /></label>
          <label className="adm-inventory__check"><input type="checkbox" checked={filters.lowStock} onChange={(event) => updateFilter("lowStock", event.target.checked)} /> Low stock only</label>
          <label className="adm-inventory__check"><input type="checkbox" checked={filters.outOfStock} onChange={(event) => updateFilter("outOfStock", event.target.checked)} /> Out of stock only</label>
          <button type="button" className="adm-btn adm-btn--small" onClick={() => setFilters({ search: "", category: "", variantStatus: "all", lowStock: false, outOfStock: false, productStatus: "all", size: "", color: "", from: "", to: "" })}>Clear filters</button>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Photo</th><th>Product</th><th>SKU</th><th>Variant</th><th>Total stock</th><th>Available</th><th>Sold</th><th>Status</th><th>Update stock</th></tr></thead>
            <tbody>
              {loading && products.length === 0 ? <tr><td className="adm-table__msg" colSpan="9">Loading inventory…</td></tr>
                  : products.length === 0 ? <tr><td className="adm-table__msg" colSpan="9">No inventory matches these filters.</td></tr>
                  : rows.map(({ product, variant }) => {
                    const key = `${product._id}:${variant._id}`;
                    const status = variant.availableStock === 0 ? "Out of stock" : variant.availableStock <= LOW_STOCK_LIMIT ? "Low stock" : "In stock";
                    return <tr key={key}>
                      <td><img className="adm-inventory__product-image" src={imageUrl(product.images?.[0])} alt={product.name} loading="lazy" /></td>
                      <td><strong>{product.name}</strong></td>
                      <td>{product.sku}</td>
                      <td>{[variant.size, variant.color].filter(Boolean).join(" · ") || "One size"}</td>
                      <td>{format(variant.totalStock)}</td>
                      <td>{format(variant.availableStock)}</td>
                      <td>{format(variant.soldQuantity)}</td>
                      <td><span className={`adm-inventory__status adm-inventory__status--${status === "In stock" ? "ok" : status === "Low stock" ? "low" : "out"}`}>{status}</span></td>
                      <td><div className="adm-inventory__adjust"><select aria-label={`Stock action for ${product.name} ${variant.size} ${variant.color}`} value={actionTypes[key] || "admin"} onChange={(event) => setActionTypes((current) => ({ ...current, [key]: event.target.value }))}><option value="admin">Manual</option><option value="restock">Add stock</option><option value="damage">Damaged</option></select><input type="number" step="1" value={delta[key] || ""} onChange={(event) => setDelta((current) => ({ ...current, [key]: event.target.value }))} aria-label={`Stock change for ${product.name} ${variant.size} ${variant.color}`} placeholder="± qty"/><button type="button" className="adm-inventory__apply" onClick={() => adjust(product._id, variant._id)}>Apply</button></div></td>
                    </tr>;
                  })}
            </tbody>
          </table>
        </div>
      </section>
    </AdminLayout>
  );
}
