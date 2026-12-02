import { useEffect, useState } from "react";
import Cropper from "react-easy-crop";
import { Link, useNavigate, useParams } from "react-router";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { adminApi } from "../../services/adminApi";
import { imageUrl } from "../../utils/shopUtils";
import "./AdminUI.css";
import "./AdminProductForm.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const MAX_IMAGES = 8;
const MAX_HIGHLIGHTS = 8;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB per image
const OUTPUT_WIDTH = 900; // images are resized to at most 900 x 1200
const ASPECT = 3 / 4; // same shape as the product cards in the store

const EMPTY = {
  name: "",
  description: "",
  highlights: [],
  sizes: [],
  variants: [],
  category: "",
  price: "",
  discountPrice: "",
  stock: "",
  isPublished: true,
  images: [],
};

/* ---------- Image helpers ---------- */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not open this image."));
    img.src = src;
  });
}

// Cuts out the chosen area and shrinks it, so the upload is small
async function cropToBlob(src, area) {
  const img = await loadImage(src);

  const width = Math.max(1, Math.min(OUTPUT_WIDTH, Math.round(area.width)));
  const height = Math.round(width / ASPECT);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; // PNG transparency becomes white
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not process the image."))),
      "image/jpeg",
      0.9
    );
  });
}

async function uploadBlob(blob) {
  const body = new FormData();
  body.append("images", blob, "product.jpg");

  const res = await fetch(`${API_URL}/api/admin/uploads`, {
    method: "POST",
    credentials: "include",
    body,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || "Upload failed. Try again.");
  return data.urls[0];
}

/* ---------- Crop dialog ---------- */

function CropDialog({ file, position, total, onCancel, onDone }) {
  const [src, setSrc] = useState("");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !working && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [working, onCancel]);

  const handleUse = async () => {
    if (!area) return;
    setWorking(true);
    setError("");
    try {
      const blob = await cropToBlob(src, area);
      await onDone(blob);
    } catch (err) {
      setError(err.message || "Something went wrong.");
      setWorking(false);
    }
  };

  return (
    <div className="adm-overlay">
      <div className="adm-modal pf-modal" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <h2 id="crop-title">
          Crop image {position} of {total}
        </h2>
        <p className="adm-modal__text">Drag to move, use the slider to zoom. The image is resized when you continue.</p>

        {error && <p className="adm-notice adm-notice--err" role="alert">{error}</p>}

        <div className="pf-crop">
          {src && (
            <Cropper
              image={src}
              crop={crop}
              zoom={zoom}
              aspect={ASPECT}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setArea(pixels)}
            />
          )}
        </div>

        <div className="pf-zoom">
          <label htmlFor="crop-zoom">Zoom</label>
          <input
            id="crop-zoom"
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </div>

        <div className="adm-modal__actions">
          <button type="button" className="adm-btn" onClick={onCancel} disabled={working}>
            Cancel
          </button>
          <button type="button" className="adm-btn adm-btn--solid" onClick={handleUse} disabled={working || !area}>
            {working ? "Uploading..." : "Use this crop"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- The form ---------- */

export default function AdminProductForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { admin, error } = useAdmin();

  const [form, setForm] = useState(EMPTY);
  const [categories, setCategories] = useState([]);
  const [loadingProduct, setLoadingProduct] = useState(editing);
  const [loadError, setLoadError] = useState("");
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [queue, setQueue] = useState([]); // chosen images waiting to be cropped
  const [queueTotal, setQueueTotal] = useState(0);
  const [cropKey, setCropKey] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    adminApi("/categories/options")
      .then((data) => setCategories(data.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!editing) return undefined;
    let active = true;

    adminApi(`/products/${id}`)
      .then((data) => {
        if (!active) return;
        const p = data.product;
        setForm({
          name: p.name,
          description: p.description,
          highlights: p.highlights,
          sizes: p.sizes || [],
          variants: p.variants || [],
          // A deleted category is not in the list, so the admin has to pick a current one
          category: p.category && !p.category.isDeleted ? p.category.id : "",
          price: String(p.price),
          discountPrice: p.discountPrice ? String(p.discountPrice) : "",
          stock: String(p.stock),
          isPublished: p.isPublished,
          images: p.images,
        });
        setLoadingProduct(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message);
        setLoadingProduct(false);
      });

    return () => {
      active = false;
    };
  }, [editing, id]);

  if (error) {
    return (
      <main className="adm-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!admin || loadingProduct) {
    return (
      <main className="adm-state">
        <p>Loading...</p>
      </main>
    );
  }

  if (loadError) {
    return (
      <AdminLayout admin={admin}>
        <div className="adm-head">
          <div>
            <h1>Product not found</h1>
            <p>{loadError}</p>
          </div>
          <Link to="/admin/products" className="adm-btn">Back to products</Link>
        </div>
      </AdminLayout>
    );
  }

  const setField = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  /* ----- images ----- */

  const handleFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const room = MAX_IMAGES - form.images.length;
    if (room <= 0) {
      setErrors((er) => ({ ...er, images: `You can add up to ${MAX_IMAGES} images.` }));
      return;
    }

    for (const file of files) {
      if (!["image/jpeg", "image/png"].includes(file.type)) {
        setErrors((er) => ({ ...er, images: `"${file.name}" is not a JPG or PNG image.` }));
        return;
      }
      if (file.size > MAX_BYTES) {
        setErrors((er) => ({ ...er, images: `"${file.name}" is larger than 5 MB.` }));
        return;
      }
    }

    const accepted = files.slice(0, room);
    setErrors((er) => ({
      ...er,
      images: files.length > room ? `Only ${room} more image(s) fit, the rest were skipped.` : "",
    }));
    setQueue(accepted);
    setQueueTotal(accepted.length);
    setCropKey((k) => k + 1);
  };

  const handleCropped = async (blob) => {
    const url = await uploadBlob(blob);
    setForm((f) => ({ ...f, images: [...f.images, url] }));
    setQueue((q) => q.slice(1));
    setCropKey((k) => k + 1);
  };

  const removeImage = (index) => {
    setField("images", form.images.filter((_, i) => i !== index));
  };

  const makeCover = (index) => {
    const next = [...form.images];
    const [picked] = next.splice(index, 1);
    next.unshift(picked);
    setField("images", next);
  };

  /* ----- highlights ----- */

  const setHighlight = (index, value) => {
    setField("highlights", form.highlights.map((h, i) => (i === index ? value : h)));
  };

  const addHighlight = () => {
    if (form.highlights.length < MAX_HIGHLIGHTS) setField("highlights", [...form.highlights, ""]);
  };

  const removeHighlight = (index) => {
    setField("highlights", form.highlights.filter((_, i) => i !== index));
  };

  const toggleSize = (size) => setForm((current) => {
    const removing = current.sizes.includes(size);
    const sizes = removing ? current.sizes.filter((value) => value !== size) : [...current.sizes, size];
    let variants = current.variants;
    if (removing) variants = variants.filter((variant) => variant.size !== size);
    else if (!variants.some((variant) => variant.size === size)) variants = [...variants, { _id: `${size}-${crypto.randomUUID()}`, size, color: "", attributes: {}, stock: 0 }];
    return { ...current, sizes, variants, stock: String(variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)) };
  });

  const updateVariant = (variantId, field, value) => setForm((current) => {
    const variants = current.variants.map((variant) => variant._id === variantId ? { ...variant, [field]: value } : variant);
    return { ...current, variants, sizes: [...new Set(variants.map((variant) => variant.size).filter(Boolean))], stock: String(variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)) };
  });
  const updateVariantStock = (variantId, value) => setForm((current) => {
    const variants = current.variants.map((variant) => variant._id === variantId ? { ...variant, stock: value === "" ? "" : Number(value) } : variant);
    return { ...current, variants, stock: String(variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)) };
  });
  const addVariant = () => setForm((current) => {
    const size = current.sizes.find((candidate) => !current.variants.some((variant) => variant.size === candidate)) || "";
    return { ...current, variants: [...current.variants, { _id: `${size || "one-size"}-${crypto.randomUUID()}`, size, color: "", attributes: {}, stock: 0 }] };
  });
  const removeVariant = (id) => setForm((current) => {
    const variants = current.variants.filter((variant) => variant._id !== id);
    return { ...current, variants, sizes: [...new Set(variants.map((variant) => variant.size).filter(Boolean))], stock: String(variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)) };
  });

  /* ----- save ----- */

  const validate = () => {
    const next = {};
    const name = form.name.trim();
    const price = Number(form.price);
    const discount = form.discountPrice === "" ? null : Number(form.discountPrice);
    const stock = Number(form.stock);

    if (name.length < 2 || name.length > 120) next.name = "Name must be 2 to 120 characters.";
    if (form.description.trim().length < 10 || form.description.trim().length > 2000)
      next.description = "Description must be 10 to 2000 characters.";
    if (!form.category) next.category = "Choose a category.";

    if (form.price === "" || !Number.isFinite(price) || price <= 0 || price > 1000000)
      next.price = "Enter a valid price.";
    if (discount !== null) {
      if (!Number.isFinite(discount) || discount <= 0) next.discountPrice = "Enter a valid discount price.";
      else if (Number.isFinite(price) && discount >= price)
        next.discountPrice = "Discount price must be lower than the price.";
    }

    if (form.stock === "" || !Number.isInteger(stock) || stock < 0 || stock > 100000)
      next.stock = "Stock must be a whole number, 0 or more.";

    if (form.highlights.some((h) => h.trim().length > 120))
      next.highlights = "Each highlight can be up to 120 characters.";

    if (form.images.length < 1) next.images = "Add at least one image.";

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSaving(true);
    setServerError("");
    try {
      await adminApi(editing ? `/products/${id}` : "/products", {
        method: editing ? "PATCH" : "POST",
        body: {
          name: form.name.trim(),
          description: form.description.trim(),
          highlights: form.highlights.map((h) => h.trim()).filter(Boolean),
          sizes: form.sizes,
          variants: form.variants.map((variant) => ({ ...variant, stock: Number(variant.stock) })),
          category: form.category,
          price: Number(form.price),
          discountPrice: form.discountPrice === "" ? null : Number(form.discountPrice),
          stock: Number(form.stock),
          images: form.images,
          isPublished: form.isPublished,
        },
      });
      navigate("/admin/products");
    } catch (err) {
      setServerError(err.message);
      setSaving(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const price = Number(form.price);
  const discount = Number(form.discountPrice);
  const percentOff =
    price > 0 && discount > 0 && discount < price ? Math.round((1 - discount / price) * 100) : 0;

  return (
    <AdminLayout admin={admin}>
      <form onSubmit={handleSubmit} noValidate>
        <Link to="/admin/products" className="pf-back">← Back to products</Link>

        <div className="adm-head">
          <div>
            <h1>{editing ? "Edit product" : "Add product"}</h1>
          </div>
          <div className="pf-head-actions">
            <Link to="/admin/products" className="adm-btn">Cancel</Link>
            <button type="submit" className="adm-btn adm-btn--solid" disabled={saving || queue.length > 0}>
              {saving ? "Saving..." : "Save product"}
            </button>
          </div>
        </div>

        {serverError && (
          <p className="adm-notice adm-notice--err" role="alert">{serverError}</p>
        )}

        <div className="pf-layout">
          <div>
            {/* Basic details */}
            <section className="adm-card pf-card">
              <h2>Basic details</h2>
              <div className="adm-form">
                <div className="adm-field">
                  <label htmlFor="name">Product name</label>
                  <input
                    id="name"
                    value={form.name}
                    maxLength={120}
                    onChange={(e) => setField("name", e.target.value)}
                    aria-invalid={!!errors.name}
                  />
                  {errors.name && <span className="adm-err">{errors.name}</span>}
                </div>

                <div className="adm-field">
                  <label htmlFor="description">Description</label>
                  <textarea
                    id="description"
                    rows={4}
                    maxLength={2000}
                    value={form.description}
                    onChange={(e) => setField("description", e.target.value)}
                    aria-invalid={!!errors.description}
                  />
                  <span className="adm-field__hint">{form.description.length}/2000</span>
                  {errors.description && <span className="adm-err">{errors.description}</span>}
                </div>

                <div className="adm-field">
                  <label>Available sizes</label>
                  <div style={{ display: "flex", gap: 18, padding: "10px 0" }}>
                    {["S", "M", "L"].map((size) => (
                      <label key={size} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <input type="checkbox" checked={form.sizes.includes(size)} onChange={() => toggleSize(size)} /> {size}
                      </label>
                    ))}
                  </div>
                  <span className="adm-field__hint">Leave unchecked for products without size choices.</span>
                </div>

                <div className="adm-field">
                  <label htmlFor="category">Category</label>
                  <select
                    id="category"
                    value={form.category}
                    onChange={(e) => setField("category", e.target.value)}
                    aria-invalid={!!errors.category}
                  >
                    <option value="">Choose a category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  {errors.category && <span className="adm-err">{errors.category}</span>}
                  {categories.length === 0 && (
                    <span className="adm-field__hint">
                      No categories yet. <Link to="/admin/categories" className="pf-link">Add one first</Link>.
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* Pricing and stock */}
            <section className="adm-card pf-card">
              <h2>Pricing and stock</h2>
              <div className="pf-row">
                <div className="adm-field">
                  <label htmlFor="price">Price (₹)</label>
                  <input
                    id="price"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.price}
                    onChange={(e) => setField("price", e.target.value)}
                    aria-invalid={!!errors.price}
                  />
                  {errors.price && <span className="adm-err">{errors.price}</span>}
                </div>

                <div className="adm-field">
                  <label htmlFor="discountPrice">Discount price (₹)</label>
                  <input
                    id="discountPrice"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.discountPrice}
                    onChange={(e) => setField("discountPrice", e.target.value)}
                    aria-invalid={!!errors.discountPrice}
                  />
                  {errors.discountPrice ? (
                    <span className="adm-err">{errors.discountPrice}</span>
                  ) : (
                    <span className="adm-field__hint">Optional. Must be lower than the price.</span>
                  )}
                </div>
              </div>

              <div className="adm-field pf-stock">
                <label htmlFor="stock">Total stock (all variants)</label>
                <input
                  id="stock"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={form.stock}
                  readOnly
                  aria-invalid={!!errors.stock}
                />
                {errors.stock && <span className="adm-err">{errors.stock}</span>}
              </div>
              <div className="adm-field pf-stock">
                <label>Variant stock</label>
                <div className="pf-variants">
                  {form.variants.map((variant) => <div className="pf-variant" key={variant._id}>
                    <select aria-label="Variant size" value={variant.size || ""} onChange={(event) => updateVariant(variant._id, "size", event.target.value)}><option value="">One size</option>{["S", "M", "L"].map((size) => <option key={size} value={size}>{size}</option>)}</select>
                    <input aria-label="Variant color" value={variant.color || ""} onChange={(event) => updateVariant(variant._id, "color", event.target.value)} placeholder="Color (optional)" />
                    <input aria-label="Variant stock" type="number" min="0" step="1" value={variant.stock} onChange={(event) => updateVariantStock(variant._id, event.target.value)} placeholder="Stock" />
                    <button type="button" className="adm-btn adm-btn--small" onClick={() => removeVariant(variant._id)}>Remove</button>
                  </div>)}
                  <button type="button" className="adm-btn adm-btn--small" onClick={addVariant}>Add variant</button>
                </div>
              </div>
            </section>

            {/* Images */}
            <section className="adm-card pf-card">
              <h2>Images</h2>

              <label
                className={`pf-drop ${dragging ? "is-dragging" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleFiles(e.dataTransfer.files);
                }}
              >
                <strong>Drag images here or browse</strong>
                <span>JPG or PNG, up to 5 MB each, up to {MAX_IMAGES} images. First image is the cover.</span>
                <input
                  type="file"
                  className="pf-sr"
                  accept="image/jpeg,image/png"
                  multiple
                  onChange={(e) => {
                    handleFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>

              {errors.images && <p className="adm-err pf-images-err">{errors.images}</p>}

              {form.images.length > 0 && (
                <ul className="pf-images">
                  {form.images.map((url, index) => (
                    <li key={url} className="pf-image">
                      <img src={imageUrl(url)} alt={index === 0 ? "Cover" : `Image ${index + 1}`} />
                      <p className="pf-image__label">{index === 0 ? "Cover" : `Image ${index + 1}`}</p>
                      <div className="pf-image__actions">
                        {index > 0 && (
                          <button type="button" onClick={() => makeCover(index)}>Make cover</button>
                        )}
                        <button type="button" onClick={() => removeImage(index)}>Remove</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Highlights */}
            <section className="adm-card pf-card">
              <h2>Highlights</h2>
              <p className="adm-field__hint pf-section-hint">
                Short points shown on the product page, for example "100% pure linen".
              </p>

              <div className="pf-highlights">
                {form.highlights.map((h, index) => (
                  <div key={index} className="pf-highlight">
                    <input
                      value={h}
                      maxLength={120}
                      placeholder={`Highlight ${index + 1}`}
                      aria-label={`Highlight ${index + 1}`}
                      onChange={(e) => setHighlight(index, e.target.value)}
                    />
                    <button
                      type="button"
                      className="adm-btn adm-btn--small"
                      onClick={() => removeHighlight(index)}
                      aria-label={`Remove highlight ${index + 1}`}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              {errors.highlights && <p className="adm-err">{errors.highlights}</p>}

              <button
                type="button"
                className="adm-btn adm-btn--small pf-add"
                onClick={addHighlight}
                disabled={form.highlights.length >= MAX_HIGHLIGHTS}
              >
                + Add highlight
              </button>
            </section>
          </div>

          {/* Side column */}
          <aside>
            <section className="adm-card pf-card">
              <h2>Visibility</h2>
              <div className="pf-switch-row">
                <span id="published-label">Published on store</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.isPublished}
                  aria-labelledby="published-label"
                  className={`pf-switch ${form.isPublished ? "is-on" : ""}`}
                  onClick={() => setField("isPublished", !form.isPublished)}
                >
                  <span />
                </button>
              </div>
              <p className="adm-field__hint">
                Unpublished products are hidden from customers but stay in your catalogue.
              </p>
            </section>

            <section className="adm-card pf-card">
              <h2>Summary</h2>
              <dl className="pf-summary">
                <div>
                  <dt>Images</dt>
                  <dd>{form.images.length}</dd>
                </div>
                <div>
                  <dt>Highlights</dt>
                  <dd>{form.highlights.filter((h) => h.trim()).length}</dd>
                </div>
                <div>
                  <dt>Discount</dt>
                  <dd>{percentOff ? `${percentOff}% off` : "None"}</dd>
                </div>
              </dl>
              <button
                type="submit"
                className="adm-btn adm-btn--solid pf-save"
                disabled={saving || queue.length > 0}
              >
                {saving ? "Saving..." : "Save product"}
              </button>
            </section>
          </aside>
        </div>
      </form>

      {queue.length > 0 && (
        <CropDialog
          key={cropKey}
          file={queue[0]}
          position={queueTotal - queue.length + 1}
          total={queueTotal}
          onCancel={() => setQueue([])}
          onDone={handleCropped}
        />
      )}
    </AdminLayout>
  );
}
