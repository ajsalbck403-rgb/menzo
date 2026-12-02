import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import AccountLayout from "../../layouts/AccountLayout";
import ChangePassword from "./ChangePassword";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";

const formatDate = (value, options) =>
  new Date(value).toLocaleDateString("en-GB", options);

function splitName(name) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { firstName: first, lastName: rest.join(" ") };
}

export default function Profile() {
  const { user, error } = useUser();
  const { state } = useLocation();
  const [addresses, setAddresses] = useState([]);
  const [deliveredOrders, setDeliveredOrders] = useState(0);

  useEffect(() => {
    Promise.all([api("/api/users/addresses"), api("/api/orders?limit=1&status=Delivered")])
      .then(([addressData, orderData]) => {
        setAddresses(addressData.addresses);
        setDeliveredOrders(orderData.total || 0);
      })
      .catch(() => {});
  }, []);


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
        <p>Loading your profile...</p>
      </main>
    );
  }

  const { firstName, lastName } = splitName(user.name);
  const defaultAddress = addresses.find((a) => a.isDefault);

  const memberSince = formatDate(user.createdAt, { month: "long", year: "numeric" }).toUpperCase();
  const location = defaultAddress
    ? `${defaultAddress.city} · ${defaultAddress.state}`.toUpperCase()
    : "";

  return (
    <AccountLayout user={user} crumb="Client profile & preferences">
      {/* Hero */}
      <section className="acc-card acc-hero">
        <span className="acc-hero__mark" aria-hidden="true">
          {(firstName[0] || "M").toUpperCase()}
        </span>
        <span className="acc-pill">Member since {memberSince}</span>
        <h1 className="acc-hero__name">{user.name}</h1>
        {location && <p className="acc-hero__loc">{location}</p>}

        <div className="acc-stat">
          <p className="acc-eyebrow">Delivered orders</p>
          <p className="acc-stat__num">{String(deliveredOrders).padStart(2, "0")}</p>
          <p className="acc-muted">{deliveredOrders ? "Orders delivered" : "No delivered orders yet"}</p>
        </div>
      </section>

      {/* Section 01 */}
      <section className="acc-card">
        <div className="acc-section-head">
          <div>
            <p className="acc-eyebrow">Section 01</p>
            <h2>Personal &amp; Contact Details</h2>
          </div>
          <Link to="/profile/edit" className="acc-link-btn">
            ✎ Edit details
          </Link>
        </div>

        {state?.saved && (
          <p className="acc-notice acc-notice--ok" role="status">Your details have been updated.</p>
        )}

        <div className="acc-form-grid">
          <div className="acc-field">
            <label>First name</label>
            <p className="acc-value">{firstName}</p>
          </div>
          <div className="acc-field">
            <label>Last name</label>
            <p className="acc-value">{lastName || "—"}</p>
          </div>
          <div className="acc-field">
            <label>
              Email address {user.isVerified && <em className="acc-verified">✓ Verified</em>}
            </label>
            <p className="acc-value">{user.email}</p>
          </div>
          <div className="acc-field">
            <label>Mobile number</label>
            <p className="acc-value">{user.phone || "Not added"}</p>
          </div>
        </div>
      </section>

      {/* Section 02 */}
      <section className="acc-card">
        <div className="acc-section-head">
          <div>
            <p className="acc-eyebrow">Section 02</p>
            <h2>Shipping Destination</h2>
          </div>
          <Link to="/addresses" className="acc-link-btn acc-link-btn--caps">
            Manage addresses ({addresses.length})
          </Link>
        </div>

        <div className="acc-panel">
          <div className="acc-panel__head">
            <span className="acc-eyebrow">Default delivery address</span>
            {defaultAddress && <span className="acc-eyebrow">{defaultAddress.label}</span>}
          </div>

          {defaultAddress ? (
            <>
              <p className="acc-panel__name">{defaultAddress.fullName}</p>
              <p className="acc-panel__text">
                {defaultAddress.line1}
                {defaultAddress.line2 ? `, ${defaultAddress.line2}` : ""}
                <br />
                {defaultAddress.city}, {defaultAddress.state} — {defaultAddress.pincode}
                <br />
                {defaultAddress.country}
              </p>
              <p className="acc-panel__text">Tel: {defaultAddress.phone}</p>
              <div className="acc-panel__links">
                <Link to="/addresses">Edit</Link>
              </div>
            </>
          ) : (
            <>
              <p className="acc-panel__text">You have not saved a delivery address yet.</p>
              <div className="acc-panel__links">
                <Link to="/addresses">Add an address</Link>
              </div>
            </>
          )}
        </div>
      </section>

      <ChangePassword />
    </AccountLayout>
  );
}
