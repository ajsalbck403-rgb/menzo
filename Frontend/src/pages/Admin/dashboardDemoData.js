// DEMO DATA ONLY.
// When orders and products exist, replace getDashboardData() with a call to the backend
// that returns the same shape, and the dashboard page will not need to change.

// Small seeded random generator, so the demo numbers stay the same on every reload
function rng(seed) {
  let s = seed;
  return function next() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TOTAL_DAYS = 180; // enough for 90 days + the 90 days before them

function buildAllDays() {
  const rand = rng(20261109);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const weekdayBoost = { 0: 1.15, 1: 0.9, 2: 1, 3: 1, 4: 1, 5: 1.1, 6: 1.25 };
  const days = [];

  for (let i = 0; i < TOTAL_DAYS; i += 1) {
    const date = new Date(today.getTime() - (TOTAL_DAYS - 1 - i) * DAY_MS);
    const trend = 1 + (i / (TOTAL_DAYS - 1)) * 0.35;
    const noise = 0.8 + rand() * 0.4;
    const revenue = Math.round((32000 * weekdayBoost[date.getDay()] * trend * noise) / 10) * 10;
    const orders = Math.max(1, Math.round(revenue / (1500 + rand() * 500)));
    const customers = Math.max(0, Math.round(orders * (0.3 + rand() * 0.2)));

    days.push({
      label: date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      revenue,
      orders,
      customers,
    });
  }

  return days;
}

const ALL_DAYS = buildAllDays();

const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
const pct = (current, previous) => (previous ? ((current - previous) / previous) * 100 : 0);

// Splits `total` by weights and gives any rounding leftover to the first part
function splitTotal(total, weights) {
  const parts = weights.map((w) => Math.floor(total * w));
  parts[0] += total - parts.reduce((a, b) => a + b, 0);
  return parts;
}

const TOP_PRODUCTS = [
  { name: "Oxford Button-Down Shirt", sku: "MZ-OXF-NVY", price: 1799, weight: 0.26 },
  { name: "Linen Casual Shirt", sku: "MZ-LIN-WHT", price: 1499, weight: 0.22 },
  { name: "Tapered Cotton Chinos", sku: "MZ-CHN-OLV", price: 1999, weight: 0.18 },
  { name: "Easy Casual Shirt", sku: "MZ-EZY-WHT", price: 1499, weight: 0.14 },
  { name: "Everyday Pocket Tee", sku: "MZ-TEE-WHT", price: 799, weight: 0.1 },
];

export function getDashboardData(days) {
  const current = ALL_DAYS.slice(-days);
  const previous = ALL_DAYS.slice(-days * 2, -days);

  const revenue = sum(current, "revenue");
  const orders = sum(current, "orders");
  const customers = sum(current, "customers");
  const prevRevenue = sum(previous, "revenue");
  const prevOrders = sum(previous, "orders");
  const prevCustomers = sum(previous, "customers");

  const aov = orders ? revenue / orders : 0;
  const prevAov = prevOrders ? prevRevenue / prevOrders : 0;

  const kpis = [
    {
      key: "revenue",
      label: "Revenue",
      format: "currency",
      value: revenue,
      delta: pct(revenue, prevRevenue),
      series: current.map((d) => d.revenue),
    },
    {
      key: "orders",
      label: "Orders",
      format: "number",
      value: orders,
      delta: pct(orders, prevOrders),
      series: current.map((d) => d.orders),
    },
    {
      key: "customers",
      label: "New customers",
      format: "number",
      value: customers,
      delta: pct(customers, prevCustomers),
      series: current.map((d) => d.customers),
    },
    {
      key: "aov",
      label: "Average order value",
      format: "currency",
      value: aov,
      delta: pct(aov, prevAov),
      series: current.map((d) => d.revenue / d.orders),
    },
  ];

  const statusCounts = splitTotal(orders, [0.58, 0.16, 0.12, 0.08, 0.06]);
  const statuses = [
    { key: "delivered", label: "Delivered", count: statusCounts[0] },
    { key: "shipped", label: "Shipped", count: statusCounts[1] },
    { key: "processing", label: "Processing", count: statusCounts[2] },
    { key: "pending", label: "Pending", count: statusCounts[3] },
    { key: "returned", label: "Returned / cancelled", count: statusCounts[4] },
  ];

  const categoryRevenue = splitTotal(revenue, [0.62, 0.26, 0.12]);
  const categories = [
    { label: "Shirts", value: categoryRevenue[0], color: "#171717" },
    { label: "Pants", value: categoryRevenue[1], color: "#c8b79e" },
    { label: "T-shirts", value: categoryRevenue[2], color: "#73776b" },
  ];

  const topProducts = TOP_PRODUCTS.map((p) => {
    const units = Math.round(orders * 1.3 * p.weight);
    return { name: p.name, sku: p.sku, units, revenue: units * p.price };
  });

  return {
    series: current,
    kpis,
    statuses,
    categories,
    topProducts,
  };
}

export const RECENT_ORDERS = [
  { id: "MZ-2619", customer: "Rahul Menon", items: 2, amount: 3298, status: "processing", when: "12 min ago" },
  { id: "MZ-2618", customer: "Ananya Nair", items: 1, amount: 1799, status: "pending", when: "47 min ago" },
  { id: "MZ-2617", customer: "Arjun Pillai", items: 3, amount: 4797, status: "shipped", when: "2 hr ago" },
  { id: "MZ-2616", customer: "Fathima Rasheed", items: 1, amount: 1499, status: "delivered", when: "5 hr ago" },
  { id: "MZ-2615", customer: "Vishnu Das", items: 2, amount: 2798, status: "shipped", when: "Yesterday" },
  { id: "MZ-2614", customer: "Meera Krishnan", items: 1, amount: 799, status: "returned", when: "Yesterday" },
];

export const LOW_STOCK = [
  { name: "Oxford Button-Down, Sky", sku: "MZ-OXF-SKY", left: 0 },
  { name: "Linen Casual Shirt, Sand", sku: "MZ-LIN-SND", left: 8 },
  { name: "Pleated Linen Trousers", sku: "MZ-PLT-OLV", left: 14 },
];
