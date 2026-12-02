import { useCallback, useEffect, useRef, useState } from "react";
import AccountLayout from "../../layouts/AccountLayout";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";

const PHONE_RE = /^\+?[0-9][0-9\s-]{8,14}$/;
const PIN_RE = /^(?!([0-9])\1{5}$)\d{6}$/;
const LABELS = ["Home", "Work", "Other"];

function AddressModal({ initial, focusNote, defaultName, defaultPhone, isFirst, onClose, onSaved }) {
  const editing = !!initial;
  const noteRef = useRef(null);
  const originalPincode = useRef(initial?.pincode || "");

  const [form, setForm] = useState({
    label: initial?.label || "Home",
    fullName: initial?.fullName || defaultName || "",
    phone: initial?.phone || defaultPhone || "",
    line1: initial?.line1 || "",
    line2: initial?.line2 || "",
    city: initial?.city || "",
    state: initial?.state || "",
    pincode: initial?.pincode || "",
    note: initial?.note || "",
    isDefault: initial ? initial.isDefault : isFirst,
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [pinLookup, setPinLookup] = useState({ loading: false, message: "", error: false });

  useEffect(() => {
    if (focusNote) noteRef.current?.focus();
  }, [focusNote]);

  useEffect(() => {
    const pincode = form.pincode.trim();
    if (!PIN_RE.test(pincode) || pincode === originalPincode.current) {
      setPinLookup({ loading: false, message: "", error: false });
      return undefined;
    }

    let active = true;
    setPinLookup({ loading: true, message: "Looking up PIN code…", error: false });
    api(`/api/postal/pincode/${encodeURIComponent(pincode)}`)
      .then((result) => {
        if (!active) return;
        setForm((current) => current.pincode.trim() === pincode ? { ...current, city: result.city, state: result.state } : current);
        setErrors((current) => ({ ...current, city: "", state: "" }));
        setPinLookup({ loading: false, message: "City and state filled from PIN code.", error: false });
      })
      .catch((error) => {
        if (active) setPinLookup({ loading: false, message: `${error.message} Enter city and state manually.`, error: true });
      });

    return () => { active = false; };
  }, [form.pincode]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
    setErrors((er) => ({ ...er, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (form.fullName.trim().length < 2) next.fullName = "Enter the recipient's name.";
    if (!PHONE_RE.test(form.phone.trim())) next.phone = "Enter a valid mobile number.";
    if (form.line1.trim().length < 5) next.line1 = "Enter the street address.";
    if (form.city.trim().length < 2) next.city = "Enter the city.";
    if (form.state.trim().length < 2) next.state = "Enter the state.";
    if (!PIN_RE.test(form.pincode.trim())) next.pincode = "Enter a valid 6-digit PIN code.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError("");
    try {
      await api(editing ? `/api/users/addresses/${initial._id}` : "/api/users/addresses", {
        method: editing ? "PATCH" : "POST",
        body: {
          ...form,
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          line1: form.line1.trim(),
          line2: form.line2.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pincode: form.pincode.trim(),
          note: form.note.trim(),
        },
      });
      onSaved();
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (name, label, props = {}) => (
    <div className={`acc-field ${props.wide ? "acc-span2" : ""}`}>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        value={form[name]}
        onChange={handleChange}
        aria-invalid={!!errors[name]}
        {...props.input}
      />
      {errors[name] && <span className="acc-err">{errors[name]}</span>}
    </div>
  );

  return (
    <div className="acc-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="acc-modal" role="dialog" aria-modal="true" aria-labelledby="addr-title">
        <div className="acc-modal__head">
          <h2 id="addr-title">{editing ? "Edit address" : "Add new address"}</h2>
          <button type="button" className="acc-icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <form className="acc-form-grid" onSubmit={handleSubmit} noValidate>
          {serverError && (
            <p className="acc-notice acc-notice--err acc-span2" role="alert">{serverError}</p>
          )}

          <div className="acc-field">
            <label htmlFor="label">Address type</label>
            <select id="label" name="label" value={form.label} onChange={handleChange}>
              {LABELS.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>

          {field("fullName", "Full name", { input: { autoComplete: "name" } })}
          {field("phone", "Mobile number", { input: { inputMode: "tel", placeholder: "+91 98765 43210" } })}
          {field("pincode", "PIN code", { input: { inputMode: "numeric", maxLength: 6 } })}
          {pinLookup.message && <p className={`acc-muted acc-span2 ${pinLookup.error ? "acc-err" : ""}`} role="status">{pinLookup.message}</p>}
          {field("line1", "Address line 1", { wide: true, input: { placeholder: "House no., street, area" } })}
          {field("line2", "Address line 2 (optional)", { wide: true, input: { placeholder: "Landmark, building" } })}
          {field("city", "City")}
          {field("state", "State")}

          <div className="acc-field acc-span2">
            <label htmlFor="note">Dispatch instructions (optional)</label>
            <textarea
              id="note"
              name="note"
              ref={noteRef}
              rows={3}
              maxLength={200}
              placeholder="e.g. Leave at front security gate if unavailable"
              value={form.note}
              onChange={handleChange}
            />
          </div>

          <label className="acc-check acc-span2">
            <input
              type="checkbox"
              name="isDefault"
              checked={form.isDefault}
              onChange={handleChange}
              disabled={editing && initial.isDefault}
            />
            <span>Use as my default delivery address</span>
          </label>

          <div className="acc-actions acc-span2">
            <button type="submit" className="acc-btn acc-btn--solid" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save address" : "Add address"}
            </button>
            <button type="button" className="acc-btn acc-btn--ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AddressBook() {
  const { user, error } = useUser();
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [modal, setModal] = useState(null); // { address, focusNote }

  const load = useCallback(async () => {
    try {
      const data = await api("/api/users/addresses");
      setAddresses(data.addresses);
      setLoadError("");
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <main className="acc-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="acc-state">
        <p>Loading...</p>
      </main>
    );
  }

  const handleDefault = async (id) => {
    setActionError("");
    try {
      await api(`/api/users/addresses/${id}/default`, { method: "PATCH" });
      await load();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleRemove = async (id) => {
    if (!window.confirm("Remove this address?")) return;
    setActionError("");
    try {
      await api(`/api/users/addresses/${id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const openAdd = () => setModal({ address: null, focusNote: false });

  return (
    <AccountLayout user={user} crumb="Address book & delivery locations">
      <div className="acc-page-head">
        <div>
          <p className="acc-eyebrow">Client logistics</p>
          <h1>Saved Addresses</h1>
          <p className="acc-muted acc-page-head__sub">
            Manage your residential and office delivery destinations for seamless checkouts.
          </p>
        </div>
        <button type="button" className="acc-btn acc-btn--solid" onClick={openAdd}>
          + Add new address
        </button>
      </div>

      {(loadError || actionError) && (
        <p className="acc-notice acc-notice--err" role="alert">{loadError || actionError}</p>
      )}

      {loading ? (
        <p className="acc-muted">Loading your addresses...</p>
      ) : (
        <div className="acc-addr-grid">
          {addresses.map((a) => (
            <article key={a._id} className="acc-addr">
              <div className="acc-addr__tags">
                {a.isDefault && <span className="acc-tag acc-tag--dark">Default</span>}
                <span className="acc-tag">{a.label}</span>
              </div>

              <h3 className="acc-addr__name">{a.fullName}</h3>
              <p className="acc-addr__phone">☎ {a.phone}</p>
              <p className="acc-addr__text">
                {a.line1}
                {a.line2 ? `, ${a.line2}` : ""}
                <br />
                {a.city}, {a.state} — {a.pincode}
                <br />
                {a.country}
              </p>

              {a.note ? (
                <div className="acc-note">
                  <p className="acc-eyebrow">Dispatch instructions</p>
                  <p>“{a.note}”</p>
                </div>
              ) : (
                <div className="acc-note acc-note--empty">
                  <p>No specific dispatch instructions added.</p>
                  <button type="button" onClick={() => setModal({ address: a, focusNote: true })}>
                    + Note
                  </button>
                </div>
              )}

              <div className="acc-addr__actions">
                <div>
                  <button type="button" onClick={() => setModal({ address: a, focusNote: false })}>Edit</button>
                  {a.note && (
                    <button type="button" onClick={() => setModal({ address: a, focusNote: true })}>Edit note</button>
                  )}
                  {!a.isDefault && (
                    <button type="button" onClick={() => handleRemove(a._id)}>Remove</button>
                  )}
                </div>
                {a.isDefault ? (
                  <span className="acc-addr__default">● Default address</span>
                ) : (
                  <button type="button" className="acc-btn acc-btn--small" onClick={() => handleDefault(a._id)}>
                    Set as default
                  </button>
                )}
              </div>
            </article>
          ))}

          <button type="button" className="acc-addr acc-addr--add" onClick={openAdd}>
            <span className="acc-addr__plus">+</span>
            <span className="acc-addr__add-title">Add a new address</span>
            <span className="acc-muted">Add a residence or office destination for faster checkouts.</span>
            <span className="acc-btn acc-btn--small">Enter details</span>
          </button>
        </div>
      )}

      {modal && (
        <AddressModal
          initial={modal.address}
          focusNote={modal.focusNote}
          defaultName={user.name}
          defaultPhone={user.phone}
          isFirst={addresses.length === 0}
          onClose={() => setModal(null)}
          onSaved={async () => {
            setModal(null);
            await load();
          }}
        />
      )}
    </AccountLayout>
  );
}
