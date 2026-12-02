import { useEffect, useState } from "react";
import AccountLayout from "../../layouts/AccountLayout";
import useUser from "../../hooks/useUser";
import { api } from "../../services/api";
import { rupees } from "../../utils/shopUtils";

function transactionDate(value) {
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function Wallet() {
  const { user, error } = useUser();
  const [wallet, setWallet] = useState({ balance: 0, transactions: [] });
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    api("/api/users/wallet")
      .then(setWallet)
      .catch((err) => setLoadError(err.message || "Could not load your wallet."));
  }, []);

  if (error) return <main className="acc-state"><p>{error}</p></main>;
  if (!user) return <main className="acc-state"><p>Loading your wallet…</p></main>;

  return (
    <AccountLayout user={user} crumb="MENZO wallet">
      <section className="acc-card">
        <p className="acc-eyebrow">MENZO Wallet</p>
        <div className="acc-section-head">
          <h1>Wallet balance</h1>
          <strong>{rupees(wallet.balance)}</strong>
        </div>
        <p className="acc-muted">Return refunds are added after the parcel is received and the return is completed. You can pay for an order with your wallet when the balance covers its total.</p>
      </section>

      <section className="acc-card">
        <div className="acc-section-head">
          <div>
            <p className="acc-eyebrow">Wallet activity</p>
            <h2>Transactions</h2>
          </div>
        </div>
        {loadError && <p className="acc-notice" role="alert">{loadError}</p>}
        {wallet.transactions.length ? (
          <div className="acc-form-grid">
            {wallet.transactions.map((transaction) => (
              <article className="acc-panel" key={transaction._id}>
                <div className="acc-panel__head">
                  <strong>{transaction.description}</strong>
                  <strong>{transaction.type === "wallet_purchase" ? "−" : "+"}{rupees(transaction.amount)}</strong>
                </div>
                <p className="acc-panel__text">Order #{transaction.order?.orderId || "—"}</p>
                <p className="acc-panel__text">{transactionDate(transaction.createdAt)}</p>
              </article>
            ))}
          </div>
        ) : !loadError ? <p className="acc-panel__text">No wallet transactions yet.</p> : null}
      </section>
    </AccountLayout>
  );
}
