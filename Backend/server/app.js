const express = require("express");
const path = require("path");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { notFound, errorHandler } = require("../middleware/errorMiddleware");

const routes = {
  auth: require("../routes/authRoutes"),
  users: require("../routes/userRoutes"),
  notifications: require("../routes/notificationRoutes"),
  products: require("../routes/publicProductRoutes"),
  postal: require("../routes/postalRoutes"),
  wishlist: require("../routes/wishlistRoutes"),
  cart: require("../routes/cartRoutes"),
  orders: require("../routes/orderRoutes"),
  reviews: require("../routes/reviewRoutes"),
  adminCoupons: require("../routes/adminCouponRoutes"),
  coupons: require("../routes/publicCouponRoutes"),
  adminAuth: require("../routes/adminAuthRoutes"),
  adminDashboard: require("../routes/adminDashboardRoutes"),
  adminCustomers: require("../routes/adminCustomerRoutes"),
  adminCategories: require("../routes/adminCategoryRoutes"),
  adminProducts: require("../routes/adminProductRoutes"),
  adminUploads: require("../routes/adminUploadRoutes"),
  adminNotifications: require("../routes/adminNotificationRoutes"),
};

const app = express();
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
app.use("/uploads", express.static(path.join(__dirname, "..", "uploads"), {
  setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
}));

app.use("/api/auth", routes.auth);
app.use("/api/users", routes.users);
app.use("/api/notifications", routes.notifications);
app.use("/api/products", routes.products);
app.use("/api/postal", routes.postal);
app.use("/api/wishlist", routes.wishlist);
app.use("/api/cart", routes.cart);
app.use("/api/orders", routes.orders);
app.use("/api/reviews", routes.reviews);
app.use("/api/admin/reviews", routes.reviews);
app.use("/api/admin/coupons", routes.adminCoupons);
app.use("/api/coupons", routes.coupons);
app.use("/api/admin/orders", routes.orders);
app.use("/api/admin", routes.adminAuth);
app.use("/api/admin/dashboard", routes.adminDashboard);
app.use("/api/admin/customers", routes.adminCustomers);
app.use("/api/admin/categories", routes.adminCategories);
app.use("/api/admin/products", routes.adminProducts);
app.use("/api/admin/uploads", routes.adminUploads);
app.use("/api/admin/notifications", routes.adminNotifications);
app.get("/api/health", (req, res) => res.json({ message: "Frontend and backend connected" }));
app.use(notFound);
app.use(errorHandler);

module.exports = app;
