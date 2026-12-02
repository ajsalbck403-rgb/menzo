import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Header, Footer } from "../../components/SiteChrome";
import useOptionalUser from "../../hooks/useOptionalUser";
import { api } from "../../services/api";
import ProductCard from "../../components/ProductCard";
import { imageUrl, rupees } from "../../utils/shopUtils";
import "./Shop.css";

const PAGE_SIZE = 12;

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name_asc", label: "Name: A to Z" },
  { value: "name_desc", label: "Name: Z to A" },
];

export default function ProductListing() {
  const { user } = useOptionalUser();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();

  // Everything the customer chose lives in the address bar, so the back button
  // and shared links work.
  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const minPrice = params.get("min") || "";
  const maxPrice = params.get("max") || "";
  const offers = params.get("offers") === "1";
  const size = params.get("size") || "";
  const color = params.get("color") || "";
  const sort = SORT_OPTIONS.some((o) => o.value === params.get("sort")) ? params.get("sort") : "newest";
  const page = Math.max(parseInt(params.get("page"), 10) || 1, 1);

  const [searchInput, setSearchInput] = useState(search);
  const [suggestions, setSuggestions] = useState([]);
  const [minInput, setMinInput] = useState(minPrice);
  const [maxInput, setMaxInput] = useState(maxPrice);
  const [priceError, setPriceError] = useState("");

  const [filters, setFilters] = useState({ categories: [], sizes: ["S", "M", "L"], colors: [], priceMin: 0, priceMax: 0 });
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const query = searchInput.trim();
    if (query.length < 2) {
      setSuggestions([]);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      api(`/api/products?search=${encodeURIComponent(query)}&page=1&limit=5&sort=name_asc`)
        .then((data) => { if (active) setSuggestions(data.items || []); })
        .catch(() => { if (active) setSuggestions([]); });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [searchInput]);

  // Change one or more filters. Going to a different filter starts again from page 1.
  const update = useCallback(
    (changes) => {
      const next = new URLSearchParams(params);
      Object.entries(changes).forEach(([key, value]) => {
        if (value === "" || value === null || value === undefined) next.delete(key);
        else next.set(key, String(value));
      });
      if (!("page" in changes)) next.delete("page");
      setParams(next);
    },
    [params, setParams]
  );

  useEffect(() => {
    if (!params.has("availability")) return;
    const next = new URLSearchParams(params);
    next.delete("availability");
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    api("/api/products/filters")
      .then(setFilters)
      .catch(() => {});
  }, []);

  // Wait until the customer stops typing before searching
  useEffect(() => {
    if (searchInput.trim() === search) return undefined;
    const t = setTimeout(() => update({ search: searchInput.trim() }), 400);
    return () => clearTimeout(t);
  }, [searchInput, search, update]);

  // Keep the price boxes in step with the address bar (back button, clear all)
  useEffect(() => {
    setMinInput(minPrice);
    setMaxInput(maxPrice);
  }, [minPrice, maxPrice]);

  const queryString = params.toString();

  useEffect(() => {
    const current = ++requestId.current;
    const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), sort });
    if (search) query.set("search", search);
    if (category) query.set("category", category);
    if (minPrice) query.set("minPrice", minPrice);
    if (maxPrice) query.set("maxPrice", maxPrice);
    if (offers) query.set("offers", "1");
    if (size) query.set("size", size);
    if (color) query.set("color", color);

    setLoading(true);
    api(`/api/products?${query}`)
      .then((data) => {
        if (current !== requestId.current) return;
        setItems(data.items);
        setTotal(data.total);
        setPages(data.pages);
        setError("");
      })
      .catch((err) => {
        if (current === requestId.current) setError(err.message);
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false);
      });
    // queryString changes whenever any filter changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryString]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [page]);

  const applyPrice = (e) => {
    e.preventDefault();
    const min = minInput.trim();
    const max = maxInput.trim();

    for (const value of [min, max]) {
      if (value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        setPriceError("Enter a valid price.");
        return;
      }
    }
    if (min !== "" && max !== "" && Number(min) > Number(max)) {
      setPriceError("Minimum cannot be more than maximum.");
      return;
    }

    setPriceError("");
    update({ min, max });
  };

  const clearAll = () => {
    setSearchInput("");
    setPriceError("");
    setParams(new URLSearchParams());
  };

  const clearSearch = () => {
    setSearchInput("");
    update({ search: "" });
  };

  const hasFilters = Boolean(search || category || minPrice || maxPrice || offers || size || color);

  const windowEnd = Math.min(pages, Math.max(1, page - 2) + 4);
  const windowStart = Math.max(1, windowEnd - 4);
  const pageNumbers = [];
  for (let n = windowStart; n <= windowEnd; n += 1) pageNumbers.push(n);

  const activeCategory = filters.categories.find((c) => c.id === category);

  return (
    <div className="acc">
      <Header user={user} />

      <main className="shop">
        <div className="shop-wrap">
          <nav className="shop-crumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <strong>Shop</strong>
          </nav>

          <div className="shop-head">
            <h1>{activeCategory ? activeCategory.name : offers ? "Offers" : "Shop"}</h1>
            <p>
              {loading ? "Loading..." : `${total} ${total === 1 ? "product" : "products"}`}
            </p>
          </div>

          {state?.notice && (
            <p className="shop-notice" role="status">{state.notice}</p>
          )}

          <div className="shop-layout">
            <aside className="shop-filters" aria-label="Filters">
              <div className="shop-filter">
                <h2>Category</h2>
                <label className="shop-radio">
                  <input
                    type="radio"
                    name="category"
                    checked={category === ""}
                    onChange={() => update({ category: "" })}
                  />
                  <span>All</span>
                </label>
                {filters.categories.map((c) => (
                  <label key={c.id} className="shop-radio">
                    <input
                      type="radio"
                      name="category"
                      checked={category === c.id}
                      onChange={() => update({ category: c.id })}
                    />
                    <span>{c.name}</span>
                  </label>
                ))}
              </div>

              <label className="shop-filter shop-filter__field"><span>Variant size</span>
                <select className="shop-filter__select" value={size} onChange={(event) => update({ size: event.target.value })} aria-label="Filter by size">
                  <option value="">All sizes</option>{(filters.sizes || ["S", "M", "L"]).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>

              <label className="shop-filter shop-filter__field"><span>Variant color</span>
                <select className="shop-filter__select" value={color} onChange={(event) => update({ color: event.target.value })} aria-label="Filter by color">
                  <option value="">All colors</option>{(filters.colors || []).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>

              <form className="shop-filter" onSubmit={applyPrice} noValidate>
                <h2>Price range (₹)</h2>
                <div className="shop-price">
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    placeholder={filters.priceMax ? `Min ${Math.floor(filters.priceMin)}` : "Min"}
                    value={minInput}
                    onChange={(e) => setMinInput(e.target.value)}
                    aria-label="Minimum price"
                  />
                  <span>to</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    placeholder={filters.priceMax ? `Max ${Math.ceil(filters.priceMax)}` : "Max"}
                    value={maxInput}
                    onChange={(e) => setMaxInput(e.target.value)}
                    aria-label="Maximum price"
                  />
                </div>
                {priceError && <p className="shop-err">{priceError}</p>}
                <button type="submit" className="shop-btn shop-btn--small">Apply</button>
              </form>

              {hasFilters && (
                <button type="button" className="shop-link-btn" onClick={clearAll}>
                  Clear all filters
                </button>
              )}
            </aside>

            <section>
              <div className="shop-toolbar">
                <div className="shop-search">
                  <input
                    type="text"
                    placeholder="Search products"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Escape") { clearSearch(); setSuggestions([]); } }}
                    aria-label="Search products"
                    aria-autocomplete="list"
                    aria-expanded={suggestions.length > 0}
                  />
                  {searchInput && (
                    <button type="button" className="shop-search__clear" onClick={clearSearch} aria-label="Clear search">
                      ✕
                    </button>
                  )}
                  {suggestions.length > 0 && (
                    <div className="shop-search-suggestions" role="listbox" aria-label="Product suggestions">
                      {suggestions.map((product) => <Link key={product.id} role="option" to={`/products/${product.id}`} onClick={() => setSuggestions([])}>
                        {product.image && <img src={imageUrl(product.image)} alt="" />}
                        <span>{product.name}<small>{rupees(product.finalPrice ?? product.discountPrice ?? product.price)}</small></span>
                      </Link>)}
                    </div>
                  )}
                </div>

                <select
                  className="shop-select"
                  value={sort}
                  onChange={(e) => update({ sort: e.target.value === "newest" ? "" : e.target.value })}
                  aria-label="Sort products"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>

              {error ? (
                <p className="shop-empty" role="alert">{error}</p>
              ) : loading && items.length === 0 ? (
                <p className="shop-empty">Loading products...</p>
              ) : items.length === 0 ? (
                <div className="shop-empty">
                  <p>No products match your search and filters.</p>
                  {hasFilters && (
                    <button type="button" className="shop-btn shop-btn--small" onClick={clearAll}>
                      Clear all filters
                    </button>
                  )}
                </div>
              ) : (
                <div className={`shop-grid ${loading ? "is-loading" : ""}`}>
                  {items.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}

              {pages > 1 && (
                <nav className="shop-pager" aria-label="Pagination">
                  <button
                    type="button"
                    className="shop-btn shop-btn--small"
                    disabled={page <= 1}
                    onClick={() => update({ page: page - 1 })}
                  >
                    Previous
                  </button>
                  {pageNumbers.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`shop-btn shop-btn--small ${n === page ? "is-current" : ""}`}
                      aria-current={n === page ? "page" : undefined}
                      onClick={() => update({ page: n })}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="shop-btn shop-btn--small"
                    disabled={page >= pages}
                    onClick={() => update({ page: page + 1 })}
                  >
                    Next
                  </button>
                </nav>
              )}
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
