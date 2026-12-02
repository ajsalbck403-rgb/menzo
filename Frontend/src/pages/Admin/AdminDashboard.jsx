import { useEffect, useState } from "react";
import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";
import { adminApi } from "../../services/adminApi";
import "./AdminDashboard.css";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

const STATUS_COLORS = {
  delivered: "#2f6b3b",
  shipped: "#3a4f6b",
  processing: "#c58a2b",
  pending: "#b9b4a6",
  returned: "#a63d2f",
};

const inr = new Intl.NumberFormat("en-IN");
const money = (n) => `₹${inr.format(Math.round(n))}`;

function compact(n) {
  if (n >= 100000) return `₹${+(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`;
  return `₹${Math.round(n)}`;
}

function niceMax(value) {
  const power = 10 ** Math.floor(Math.log10(value || 1));
  const n = value / power;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * power;
}

/* ---------- Small charts (plain SVG, no libraries) ---------- */

function Sparkline({ values }) {
  const w = 120;
  const h = 32;
  const pad = 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const points = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1 || 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg className="dash-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function RevenueChart({ series }) {
  const [hover, setHover] = useState(null);

  const W = 720;
  const H = 260;
  const L = 52;
  const R = 12;
  const T = 16;
  const B = 28;

  const max = niceMax(Math.max(...series.map((d) => d.revenue)));
  const x = (i) => L + (i / (series.length - 1 || 1)) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);

  const line = series
    .map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.revenue).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${x(series.length - 1).toFixed(1)} ${H - B} L${x(0).toFixed(1)} ${H - B} Z`;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelCount = Math.min(6, series.length);
  const labelIndexes = Array.from({ length: labelCount }, (_, i) =>
    Math.round((i / (labelCount - 1 || 1)) * (series.length - 1))
  );

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const index = Math.round(((px - L) / (W - L - R)) * (series.length - 1));
    setHover(Math.min(series.length - 1, Math.max(0, index)));
  };

  const point = hover === null ? null : series[hover];
  const leftPct = point ? Math.min(88, Math.max(12, (x(hover) / W) * 100)) : 0;
  const topPct = point ? (y(point.revenue) / H) * 100 : 0;

  return (
    <div className="dash-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Daily revenue for the last ${series.length} days`}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="dashArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c8b79e" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#c8b79e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e6e2d8" strokeDasharray={t === 0 ? "0" : "3 4"} />
            <text x={L - 8} y={y(t) + 3} textAnchor="end" className="dash-axis">
              {compact(t)}
            </text>
          </g>
        ))}

        <path d={area} fill="url(#dashArea)" />
        <path d={line} fill="none" stroke="#171717" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />

        {labelIndexes.map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="dash-axis">
            {series[i].label}
          </text>
        ))}

        {point && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#171717" strokeOpacity="0.25" />
            <circle cx={x(hover)} cy={y(point.revenue)} r="4.5" fill="#fff" stroke="#171717" strokeWidth="2" />
          </g>
        )}
      </svg>

      {point && (
        <div className="dash-tip" style={{ left: `${leftPct}%`, top: `${topPct}%` }}>
          <strong>{money(point.revenue)}</strong>
          <span>
            {point.label} · {point.orders} orders
          </span>
        </div>
      )}
    </div>
  );
}

function Donut({ parts }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let offset = 0;

  return (
    <svg
      className="dash-donut"
      viewBox="0 0 100 100"
      role="img"
      aria-label={`Revenue by category: ${parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}`}
    >
      <circle cx="50" cy="50" r={r} fill="none" stroke="#eee9de" strokeWidth="14" />
      {parts.map((p) => {
        const len = (p.value / total) * c;
        const circle = (
          <circle
            key={p.label}
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={p.color}
            strokeWidth="14"
            strokeDasharray={`${len} ${c - len}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 50 50)"
          />
        );
        offset += len;
        return circle;
      })}
      <text x="50" y="49" textAnchor="middle" className="dash-donut__big">
        {compact(total)}
      </text>
      <text x="50" y="60" textAnchor="middle" className="dash-donut__small">
        revenue
      </text>
    </svg>
  );
}

/* ---------- Widgets ---------- */

function Kpi({ kpi, rangeLabel }) {
  const up = kpi.delta >= 0;
  return (
    <article className="dash-card dash-kpi">
      <p className="dash-eyebrow">{kpi.label}</p>
      <p className="dash-kpi__value">
        {kpi.format === "currency" ? money(kpi.value) : inr.format(Math.round(kpi.value))}
      </p>
      <p className="dash-kpi__delta">
        <span className={up ? "is-up" : "is-down"}>
          {up ? "▲" : "▼"} {Math.abs(kpi.delta).toFixed(1)}%
        </span>{" "}
        vs previous {rangeLabel}
      </p>
      <Sparkline values={kpi.series} />
    </article>
  );
}

export default function AdminDashboard() {
  const { admin, error } = useAdmin();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!admin) return;
    let active = true;
    setData(null);
    setLoadError("");
    adminApi(`/dashboard?days=${days}`)
      .then((result) => { if (active) setData(result); })
      .catch((err) => { if (active) setLoadError(err.message); });
    return () => { active = false; };
  }, [admin, days]);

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

  if (loadError) return <main className="adm-state"><p>{loadError}</p></main>;
  if (!data) return <main className="adm-state"><p>Loading live dashboard data…</p></main>;

  const rangeLabel = `${days} days`;
  const totalOrders = data.statuses.reduce((s, x) => s + x.count, 0) || 1;
  const maxUnits = Math.max(...data.topProducts.map((p) => p.units)) || 1;
  const categoryTotal = data.categories.reduce((s, c) => s + c.value, 0) || 1;
  const firstName = admin.name.split(" ")[0];
  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <AdminLayout admin={admin}>
      <div className="adm-head">
        <div>
          <h1>Dashboard</h1>
          <p>
            Welcome back, {firstName}. {today}
          </p>
        </div>

        <div className="dash-range" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              aria-pressed={days === r.days}
              onClick={() => setDays(r.days)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI row */}
      <section className="dash-kpis" aria-label="Key numbers">
        {data.kpis.map((kpi) => (
          <Kpi key={kpi.key} kpi={kpi} rangeLabel={rangeLabel} />
        ))}
      </section>

      <section className="dash-inventory-overview" aria-label="Inventory overview">
        <div className="dash-inventory-overview__heading"><h2>Inventory overview</h2><p className="dash-muted">Live stock across active products</p></div>
        {[
          ["Total products", data.inventoryOverview.products],
          ["Total variants", data.inventoryOverview.variants],
          ["Available stock", data.inventoryOverview.availableStock],
          ["Low stock products", data.inventoryOverview.lowStockProducts],
          ["Out of stock products", data.inventoryOverview.outOfStockProducts],
        ].map(([label, value]) => <article className="dash-card dash-inventory-stat" key={label}><span className="dash-muted">{label}</span><strong>{inr.format(value)}</strong></article>)}
      </section>

      {/* Revenue + order status */}
      <div className="dash-grid">
        <section className="dash-card dash-span-8">
          <div className="dash-card__head">
            <h2>Revenue</h2>
            <p className="dash-muted">Daily, last {rangeLabel}</p>
          </div>
          <RevenueChart series={data.series} />
        </section>

        <section className="dash-card dash-span-4">
          <div className="dash-card__head">
            <h2>Orders by status</h2>
            <p className="dash-muted">{inr.format(totalOrders)} orders</p>
          </div>

          <div className="dash-stack" aria-hidden="true">
            {data.statuses.map((s) => (
              <span
                key={s.key}
                style={{ width: `${(s.count / totalOrders) * 100}%`, background: STATUS_COLORS[s.key] }}
              />
            ))}
          </div>

          <ul className="dash-legend">
            {data.statuses.map((s) => (
              <li key={s.key}>
                <span className="dash-dot" style={{ background: STATUS_COLORS[s.key] }} />
                <span className="dash-legend__label">{s.label}</span>
                <strong>{inr.format(s.count)}</strong>
                <span className="dash-muted">{Math.round((s.count / totalOrders) * 100)}%</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Top products + categories */}
        <section className="dash-card dash-span-8">
          <div className="dash-card__head">
            <h2>Top selling products</h2>
            <p className="dash-muted">By units, last {rangeLabel}</p>
          </div>

          <ol className="dash-top">
            {data.topProducts.length ? data.topProducts.map((p, i) => (
              <li key={p.id || p.name}>
                <span className="dash-top__rank">{i + 1}</span>
                <div className="dash-top__main">
                  <div className="dash-top__row">
                    <p>
                      <strong>{p.name}</strong>
                      {p.sku && <span className="dash-muted"> {p.sku}</span>}
                    </p>
                    <p>
                      <strong>{inr.format(p.units)}</strong> <span className="dash-muted">units</span>
                    </p>
                  </div>
                  <div className="dash-bar">
                    <span style={{ width: `${(p.units / maxUnits) * 100}%` }} />
                  </div>
                </div>
                <span className="dash-top__rev">{money(p.revenue)}</span>
              </li>
            )) : <li className="dash-muted">No paid sales in this period yet.</li>}
          </ol>
        </section>

        <section className="dash-card dash-span-4">
          <div className="dash-card__head">
            <h2>Sales by category</h2>
            <p className="dash-muted">Share of revenue</p>
          </div>

          <div className="dash-cat">
            <Donut parts={data.categories} />
            <ul className="dash-legend">
              {data.categories.length ? data.categories.map((c) => (
                <li key={c.label}>
                  <span className="dash-dot" style={{ background: c.color }} />
                  <span className="dash-legend__label">{c.label}</span>
                  <strong>{Math.round((c.value / categoryTotal) * 100)}%</strong>
                </li>
              )) : <li className="dash-muted">No category sales in this period yet.</li>}
            </ul>
          </div>
        </section>

        {/* Recent orders + low stock */}
        <section className="dash-card dash-span-8">
          <div className="dash-card__head">
            <h2>Recent orders</h2>
            <p className="dash-muted">Latest activity</p>
          </div>

          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Items</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                  <th scope="col">Placed</th>
                </tr>
              </thead>
              <tbody>
                {data.recentOrders.length ? data.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="dash-mono">{o.id}</td>
                    <td>{o.customer}</td>
                    <td>{o.items}</td>
                    <td>{money(o.amount)}</td>
                    <td>
                      <span className={`dash-pill dash-pill--${({ "Out for Delivery": "shipped", Confirmed: "processing", Cancelled: "returned" }[o.status] || o.status.toLowerCase())}`}>{o.status}</span>
                    </td>
                    <td className="dash-muted">{o.when}</td>
                  </tr>
                )) : <tr><td className="dash-muted" colSpan="6">No orders have been placed yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="dash-card dash-span-4">
          <div className="dash-card__head">
            <h2>Low stock</h2>
            <p className="dash-muted">Needs restocking</p>
          </div>

          <ul className="dash-low">
            {data.lowStock.length ? data.lowStock.map((p) => (
              <li key={p.id}>
                <div>
                  <p>
                    <strong>{p.name}</strong>
                  </p>
                  <p className="dash-muted dash-mono">Stock ID {p.id.slice(-6).toUpperCase()}</p>
                </div>
                <span className={`dash-left ${p.left === 0 ? "is-out" : "is-low"}`}>
                  {p.left === 0 ? "Out of stock" : `${p.left} left`}
                </span>
              </li>
            )) : <li className="dash-muted">All products are above the low-stock threshold.</li>}
          </ul>
        </section>
      </div>
    </AdminLayout>
  );
}
