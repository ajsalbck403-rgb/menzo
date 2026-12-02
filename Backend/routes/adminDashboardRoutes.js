const express = require("express");
const Order = require("../models/orderModel");
const Product = require("../models/productModel");
const User = require("../models/userModel");
const requireAdmin = require("../middleware/adminMiddleware");

const router = express.Router();
router.use(requireAdmin);

const startOfDay = (date) => {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
};
const dateKey = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isRevenueOrder = (order) =>
  order.status !== "Cancelled" && ["paid", "refund_pending"].includes(order.paymentStatus);
const pct = (current, previous) => previous ? ((current - previous) / previous) * 100 : 0;
const STATUS_ROWS = [
  { key: "delivered", label: "Delivered" },
  { key: "shipped", label: "Shipped" },
  { key: "processing", label: "Processing" },
  { key: "pending", label: "Pending" },
  { key: "returned", label: "Returned / cancelled" },
];
const CATEGORY_COLORS = ["#171717", "#c8b79e", "#73776b", "#a63d2f", "#3a4f6b"];

router.get("/", async (req, res) => {
  try {
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const today = startOfDay(new Date());
    const currentStart = new Date(today);
    currentStart.setDate(currentStart.getDate() - days + 1);
    const previousStart = new Date(currentStart);
    previousStart.setDate(previousStart.getDate() - days);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const [orders, users, recentOrders, inventoryProducts] = await Promise.all([
      Order.find({ createdAt: { $gte: previousStart, $lt: tomorrow } }).select("orderId customer total status paymentStatus returnRequest items createdAt").lean(),
      User.find({ createdAt: { $gte: previousStart, $lt: tomorrow }, role: "user" }).select("createdAt").lean(),
      Order.find().sort({ createdAt: -1 }).limit(6).select("orderId customer total status items createdAt").lean(),
      Product.find({ isDeleted: false }).select("name stock variants._id variants.stock _id").lean(),
    ]);

    const stockForProduct = (product) => (product.variants?.length
      ? product.variants.reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0)
      : Number(product.stock) || 0);
    const inventoryOverview = {
      products: inventoryProducts.length,
      variants: inventoryProducts.reduce((sum, product) => sum + (product.variants?.length || 0), 0),
      availableStock: inventoryProducts.reduce((sum, product) => sum + stockForProduct(product), 0),
      lowStockProducts: inventoryProducts.filter((product) => stockForProduct(product) > 0 && stockForProduct(product) <= 5).length,
      outOfStockProducts: inventoryProducts.filter((product) => stockForProduct(product) <= 0).length,
    };
    const lowStock = inventoryProducts
      .map((product) => ({ ...product, available: stockForProduct(product) }))
      .filter((product) => product.available > 0 && product.available <= 10)
      .sort((a, b) => a.available - b.available || a.name.localeCompare(b.name))
      .slice(0, 8);

    const currentOrders = orders.filter((o) => o.createdAt >= currentStart);
    const previousOrders = orders.filter((o) => o.createdAt >= previousStart && o.createdAt < currentStart);
    const revenue = (list) => list.filter(isRevenueOrder).reduce((sum, o) => sum + (o.total || 0), 0);
    const currentRevenue = revenue(currentOrders);
    const previousRevenue = revenue(previousOrders);
    const currentCustomers = users.filter((u) => u.createdAt >= currentStart).length;
    const previousCustomers = users.filter((u) => u.createdAt >= previousStart && u.createdAt < currentStart).length;
    const countOrders = (list) => list.length;
    const currentPaidOrders = currentOrders.filter(isRevenueOrder);
    const previousPaidOrders = previousOrders.filter(isRevenueOrder);
    const currentAov = currentPaidOrders.length ? currentRevenue / currentPaidOrders.length : 0;
    const previousAov = previousPaidOrders.length ? previousRevenue / previousPaidOrders.length : 0;

    const series = [];
    for (let i = 0; i < days; i += 1) {
      const date = new Date(currentStart);
      date.setDate(date.getDate() + i);
      const key = dateKey(date);
      const dailyOrders = currentOrders.filter((o) => dateKey(o.createdAt) === key);
      const dailyPaidOrders = dailyOrders.filter(isRevenueOrder);
      series.push({
        date: key,
        label: date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        revenue: Math.round(revenue(dailyOrders)),
        orders: dailyOrders.length,
        paidOrders: dailyPaidOrders.length,
        customers: users.filter((u) => dateKey(u.createdAt) === key).length,
      });
    }

    const statusCount = { delivered: 0, shipped: 0, processing: 0, pending: 0, returned: 0 };
    for (const order of currentOrders) {
      if (order.status === "Cancelled" || (order.status === "Delivered" && ["requested", "accepted", "pickup_scheduled", "picked_up", "completed"].includes(order.returnRequest?.status))) statusCount.returned += 1;
      else if (order.status === "Delivered") statusCount.delivered += 1;
      else if (["Shipped", "Out for Delivery"].includes(order.status)) statusCount.shipped += 1;
      else if (order.status === "Confirmed") statusCount.processing += 1;
      else if (order.status === "Pending") statusCount.pending += 1;
    }
    const statuses = STATUS_ROWS.map((row) => ({ ...row, count: statusCount[row.key] }));

    const revenueOrders = currentOrders.filter(isRevenueOrder);
    const productIds = [...new Set(revenueOrders.flatMap((o) => o.items.flatMap((i) => i.product ? [String(i.product)] : [])))];
    const products = productIds.length ? await Product.find({ _id: { $in: productIds } }).populate("category", "name").select("name category").lean() : [];
    const productById = new Map(products.map((p) => [String(p._id), p]));
    const topMap = new Map();
    const categoryMap = new Map();
    for (const order of revenueOrders) {
      for (const item of order.items) {
        const key = String(item.product || item.name);
        const product = productById.get(String(item.product));
        const top = topMap.get(key) || { id: key, name: item.name || product?.name || "Product", units: 0, revenue: 0 };
        top.units += item.quantity || 0;
        top.revenue += item.lineTotal || 0;
        topMap.set(key, top);
        const categoryName = product?.category?.name || "Other";
        categoryMap.set(categoryName, (categoryMap.get(categoryName) || 0) + (item.lineTotal || 0));
      }
    }
    const topProducts = [...topMap.values()].sort((a, b) => b.units - a.units).slice(0, 5);
    const categories = [...categoryMap.entries()].sort((a, b) => b[1] - a[1]).map(([label, value], index) => ({ label, value: Math.round(value), color: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }));

    const recent = recentOrders.map((o) => ({
      id: o.orderId,
      customer: o.customer?.name || "Customer",
      items: o.items.reduce((sum, item) => sum + (item.quantity || 0), 0),
      amount: o.total || 0,
      status: o.status,
      when: new Date(o.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
    }));

    return res.json({
      days,
      series,
      kpis: [
        { key: "revenue", label: "Revenue", format: "currency", value: Math.round(currentRevenue), delta: pct(currentRevenue, previousRevenue), series: series.map((d) => d.revenue) },
        { key: "orders", label: "Orders", format: "number", value: countOrders(currentOrders), delta: pct(countOrders(currentOrders), countOrders(previousOrders)), series: series.map((d) => d.orders) },
        { key: "customers", label: "New customers", format: "number", value: currentCustomers, delta: pct(currentCustomers, previousCustomers), series: series.map((d) => d.customers) },
        { key: "aov", label: "Average order value", format: "currency", value: Math.round(currentAov), delta: pct(currentAov, previousAov), series: series.map((d) => d.paidOrders ? d.revenue / d.paidOrders : 0) },
      ],
      statuses,
      categories,
      topProducts,
      recentOrders: recent,
      lowStock: lowStock.map((p) => ({ id: String(p._id), name: p.name, left: p.available })),
      inventoryOverview,
    });
  } catch (error) {
    console.error("Admin dashboard load failed:", error);
    return res.status(500).json({ error: { message: "Could not load dashboard data." } });
  }
});

module.exports = router;
