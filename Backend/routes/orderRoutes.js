const express = require("express");
const mongoose = require("mongoose");
const PDFDocument = require("pdfkit");
const Order = require("../models/orderModel");
const User = require("../models/userModel");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const StockMovement = require("../models/stockMovementModel");
const Notification = require("../models/notificationModel");
const WalletTransaction = require("../models/walletTransactionModel");
const requireAuth = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/adminMiddleware");
const { getVariants, getVariantById } = require("../utils/productRules");
const { schemas, validateBody } = require("../validators/requestValidation");
const { walletLedgerBalance, creditReturnToWallet, refundWalletPurchase } = require("../services/walletService");
const { roundMoney } = require("../utils/money");
const controller = require("../controllers/orderController");

const router = express.Router();
const round = roundMoney;
const fail = (res, status, message) => res.status(status).json({ error: { message } });
const userId = (req) => req.user._id || req.user.id;

router.use((req, res, next) => req.path.startsWith("/admin") ? next() : requireAuth(req, res, next));
router.param("id", (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return fail(res, 400, "Enter a valid order ID.");
  next();
});

router.get("/", controller.listMine);
router.post("/quote", controller.quote);

router.post("/checkout", controller.checkout);

router.post("/:id/retry-payment", controller.retryPayment);
router.post("/:id/payment-failure", controller.paymentFailure);

router.post("/:id/verify-payment", controller.verifyPayment);

router.get("/:id/invoice", async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, user: userId(req) });
    if (!order) return fail(res, 404, "Order not found.");

    const filename = `MENZO-${order.orderId}-invoice.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "private, no-store");

    const pdf = new PDFDocument({ size: "A4", margins: { top: 46, right: 48, bottom: 48, left: 48 }, info: { Title: `Invoice ${order.orderId}`, Author: "MENZO" } });
    pdf.pipe(res);
    const pageWidth = pdf.page.width;
    const left = 48;
    const right = pageWidth - 48;
    const width = right - left;
    const formatAmount = (amount) => `INR ${Number(amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const address = order.address || {};
    const addressLines = [address.fullName, address.line1, address.line2, [address.city, address.state, address.pincode].filter(Boolean).join(", "), address.phone].filter(Boolean);
    const dateText = new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
    const rule = (y, color = "#dedbd3") => pdf.moveTo(left, y).lineTo(right, y).strokeColor(color).lineWidth(0.7).stroke();

    // Brand header
    pdf.fillColor("#171717").font("Helvetica-Bold").fontSize(22).text("M E N Z O", left, 46, { characterSpacing: 2 });
    pdf.fillColor("#77746d").font("Helvetica").fontSize(9).text("MODERN ESSENTIALS · ONLINE STORE", left, 75);
    pdf.fillColor("#171717").font("Helvetica-Bold").fontSize(20).text("INVOICE", left, 112, { align: "left" });
    pdf.fillColor("#77746d").font("Helvetica").fontSize(9).text("Order purchase receipt", left, 139);
    pdf.fillColor("#171717").font("Helvetica-Bold").fontSize(10).text(`INVOICE  ${order.orderId}`, 300, 116, { width: right - 300, align: "right" });
    pdf.fillColor("#55534e").font("Helvetica").fontSize(9).text(`DATE  ${dateText}`, 300, 137, { width: right - 300, align: "right" });
    rule(163, "#171717");

    // Customer and delivery information
    const split = left + width / 2 + 16;
    pdf.fillColor("#77746d").font("Helvetica-Bold").fontSize(8).text("BILL TO", left, 181, { characterSpacing: 1 });
    pdf.fillColor("#171717").font("Helvetica-Bold").fontSize(10).text(order.customer?.name || "Customer", left, 198, { width: width / 2 - 24 });
    pdf.fillColor("#55534e").font("Helvetica").fontSize(9).text(order.customer?.email || "", left, 214, { width: width / 2 - 24 });
    pdf.fillColor("#77746d").font("Helvetica-Bold").fontSize(8).text("SHIP TO", split, 181, { characterSpacing: 1 });
    pdf.fillColor("#171717").font("Helvetica").fontSize(9).text(addressLines.join("\n") || "Address not available", split, 198, { width: right - split, lineGap: 3 });
    const detailsY = Math.max(272, pdf.y + 18);
    pdf.fillColor("#77746d").font("Helvetica-Bold").fontSize(8).text("PAYMENT METHOD", left, detailsY, { characterSpacing: 0.6 });
    pdf.fillColor("#171717").font("Helvetica").fontSize(9).text(order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentMethod === "wallet" ? "MENZO Wallet" : "Razorpay online payment", left, detailsY + 15);
    pdf.fillColor("#77746d").font("Helvetica-Bold").fontSize(8).text("PAYMENT STATUS", split, detailsY, { characterSpacing: 0.6 });
    pdf.fillColor("#171717").font("Helvetica").fontSize(9).text(String(order.paymentStatus || "pending").replaceAll("_", " ").toUpperCase(), split, detailsY + 15);

    // Itemized products table
    let tableY = detailsY + 48;
    const cols = { item: left + 12, qty: 340, price: 410, amount: right - 12 };
    const drawTableHeader = (y) => {
      pdf.rect(left, y, width, 27).fill("#171717");
      pdf.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8);
      pdf.text("ITEM", cols.item, y + 9, { width: 250 });
      pdf.text("QTY", cols.qty, y + 9, { width: 34, align: "right" });
      pdf.text("UNIT PRICE", cols.price - 45, y + 9, { width: 82, align: "right" });
      pdf.text("AMOUNT", cols.amount - 92, y + 9, { width: 80, align: "right" });
      return y + 27;
    };
    tableY = drawTableHeader(tableY);
    const items = order.items || [];
    for (const [index, item] of items.entries()) {
      pdf.font("Helvetica").fontSize(9);
      const nameHeight = pdf.heightOfString(item.name || "Product", { width: 230, lineGap: 2 });
      const rowHeight = Math.max(34, nameHeight + 18);
      if (tableY + rowHeight > pdf.page.height - 150) {
        pdf.addPage();
        tableY = 48;
        tableY = drawTableHeader(tableY);
      }
      if (index % 2 === 1) pdf.rect(left, tableY, width, rowHeight).fill("#f7f6f2");
      pdf.fillColor("#171717").font("Helvetica").fontSize(9).text(`${item.name || "Product"}${item.size ? ` · Size ${item.size}` : ""}`, cols.item, tableY + 10, { width: 230, lineGap: 2 });
      pdf.text(String(item.quantity || 0), cols.qty, tableY + 10, { width: 34, align: "right" });
      pdf.text(formatAmount(item.unitPrice), cols.price - 45, tableY + 10, { width: 82, align: "right" });
      pdf.text(formatAmount(item.lineTotal), cols.amount - 92, tableY + 10, { width: 80, align: "right" });
      tableY += rowHeight;
      rule(tableY);
    }

    // Aligned totals block
    tableY += 20;
    if (tableY + 115 > pdf.page.height - 68) {
      pdf.addPage();
      tableY = 48;
    }
    const totalsX = right - 210;
    const drawTotal = (label, value, y, opts = {}) => {
      pdf.fillColor(opts.strong ? "#171717" : "#55534e").font(opts.strong ? "Helvetica-Bold" : "Helvetica").fontSize(opts.strong ? 12 : 9);
      pdf.text(label, totalsX, y, { width: 105 });
      pdf.text(value, totalsX + 105, y, { width: 105, align: "right" });
    };
    drawTotal("Subtotal", formatAmount(order.subtotal), tableY); tableY += 18;
    if (order.discount > 0) { drawTotal(order.couponCode ? `Discount (${order.couponCode})` : "Discount", `- ${formatAmount(order.discount)}`, tableY); tableY += 18; }
    drawTotal("Shipping", order.shipping ? formatAmount(order.shipping) : "Free", tableY); tableY += 18;
    rule(tableY + 5, "#171717");
    drawTotal("TOTAL DUE", formatAmount(order.total), tableY + 15, { strong: true });

    const footerY = pdf.page.height - 70;
    rule(footerY - 12);
    pdf.fillColor("#77746d").font("Helvetica").fontSize(8).text("Thank you for shopping with MENZO.", left, footerY, { width, align: "center" });
    pdf.text("This invoice was generated electronically and does not require a signature.", left, footerY + 13, { width, align: "center" });
    pdf.end();
  } catch (error) {
    console.error("Invoice generation failed:", error);
    if (!res.headersSent) return fail(res, 500, "Could not generate the invoice.");
    res.destroy(error);
  }
});

router.get("/:id", async (req, res) => { const order = await Order.findOne({ _id: req.params.id, user: userId(req) }).lean(); return order ? res.json({ order }) : fail(res, 404, "Order not found."); });

router.post("/:id/cancel", controller.cancel);
router.post("/:id/return", controller.requestReturn);

router.get("/admin/list", requireAdmin, controller.listAdmin);
router.get("/admin/orders/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, "Order not found.");
  const order = await Order.findById(req.params.id).populate("user", "phone").lean();
  if (order?.paymentMethod === "razorpay" && !["paid", "refund_pending", "wallet_refunded"].includes(order.paymentStatus)) return fail(res, 404, "Order not found.");
  return order ? res.json({ order }) : fail(res, 404, "Order not found.");
});
router.patch("/admin/:id/status", requireAdmin, controller.updateStatus);
router.patch("/admin/:id/tracking", requireAdmin, async (req, res) => {
  const validation = validateBody(schemas.tracking, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  const { courier, number, url } = validation.data;
  const order = await Order.findById(req.params.id); if (!order) return fail(res, 404, "Order not found.");
  const nextTracking = { courier: String(courier).trim().slice(0, 100), number: String(number).trim().slice(0, 100), url: String(url).trim().slice(0, 500) };
  const changed = ["courier", "number", "url"].some((key) => (order.tracking?.[key] || "") !== nextTracking[key]);
  order.tracking = nextTracking;
  await order.save();
  if (changed && (nextTracking.courier || nextTracking.number || nextTracking.url)) {
    const details = [nextTracking.courier, nextTracking.number && `Tracking ID ${nextTracking.number}`].filter(Boolean).join(" · ");
    await Notification.create({
      user: order.user,
      type: "order",
      title: "Order tracking updated",
      message: `Tracking details for order ${order.orderId} are ready${details ? `: ${details}` : ""}. Open My Orders to view the courier tracking link.`,
    }).catch((error) => console.error("Could not notify customer about tracking update:", error));
  }
  res.json({ order });
});
router.patch("/admin/:id/return", requireAdmin, async (req, res) => {
  const validation = validateBody(schemas.returnDecision, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  const { decision } = validation.data;
  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      order = await Order.findById(req.params.id).session(session);
      if (!order) throw Object.assign(new Error("Order not found."), { status: 404 });
      if (order.returnRequest.status !== "requested") throw Object.assign(new Error("No pending return request."), { status: 409 });
      order.returnRequest.status = decision;
      order.returnRequest.reviewedAt = new Date();
      await order.save({ session });
    });
  } catch (e) { return fail(res, e.status || 500, e.message || "Could not update return request."); }
  finally { await session.endSession(); }
  const returnedProductNames = order.returnRequest.items?.length ? order.returnRequest.items.map((item) => item.name).join(", ") : "the products";
  const message = decision === "accepted"
    ? `Your return for ${returnedProductNames} on order ${order.orderId} is approved. The courier pickup will be scheduled next. Your wallet will be credited after the return is received and completed.`
    : `Your return request for ${returnedProductNames} on order ${order.orderId} was not approved.`;
  await Notification.create({ user: order.user, type: "order", title: decision === "accepted" ? "Return approved" : "Return request update", message }).catch((error) => console.error("Could not notify customer about return decision:", error));
  res.json({ order });
});
router.patch("/admin/:id/return/pickup", requireAdmin, async (req, res) => {
  const validation = validateBody(schemas.tracking, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  const { courier, number, url } = validation.data;
  if (!courier) return fail(res, 400, "Enter the courier team name before scheduling pickup.");
  const order = await Order.findById(req.params.id);
  if (!order || !["accepted", "pickup_scheduled"].includes(order.returnRequest.status)) return fail(res, 409, "Approve the return before scheduling its pickup.");
  const changed = order.returnRequest.status !== "pickup_scheduled" || order.returnRequest.tracking?.courier !== courier || order.returnRequest.tracking?.number !== number || order.returnRequest.tracking?.url !== url;
  order.returnRequest.tracking = { courier, number, url };
  order.returnRequest.status = "pickup_scheduled";
  order.returnRequest.pickupScheduledAt ||= new Date();
  await order.save();
  if (changed) await Notification.create({ user: order.user, type: "order", title: "Return pickup scheduled", message: `A courier pickup for ${order.returnRequest.items?.map((item) => item.name).join(", ") || "your return"} on order ${order.orderId} has been scheduled${number ? ` · Tracking ID ${number}` : ""}. Open My Orders to track the pickup.` }).catch((error) => console.error("Could not notify customer about return pickup:", error));
  res.json({ order });
});
router.patch("/admin/:id/return/picked-up", requireAdmin, async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order || order.returnRequest.status !== "pickup_scheduled") return fail(res, 409, "Schedule a courier pickup before marking it picked up.");
  order.returnRequest.status = "picked_up";
  order.returnRequest.pickedUpAt = new Date();
  await order.save();
  await Notification.create({ user: order.user, type: "order", title: "Return parcel picked up", message: `The courier has picked up your return for order ${order.orderId}. We will update you when it is received.` }).catch((error) => console.error("Could not notify customer about return pickup:", error));
  res.json({ order });
});
router.post("/admin/:id/return/complete", requireAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  let order;
  let completedNow = false;
  try {
    await session.withTransaction(async () => {
      order = await Order.findById(req.params.id).session(session);
      if (!order) throw Object.assign(new Error("Order not found."), { status: 404 });
      // A retry after a successful completion must not restore stock twice.
      if (order.returnRequest.status === "completed") return;
      if (order.returnRequest.status !== "picked_up" || !order.stockAdjusted) {
        throw Object.assign(new Error("Mark the parcel picked up before completing the return."), { status: 409 });
      }
      await creditReturnToWallet(order, session);
      const returnItems = order.returnRequest.items?.length ? order.returnRequest.items : order.items;
      for (let index = 0; index < returnItems.length; index += 1) {
        const item = returnItems[index];
        const before = await Product.findOneAndUpdate({ _id: item.product, variants: { $elemMatch: { _id: item.variantId } } }, { $inc: { stock: item.quantity, "variants.$.stock": item.quantity } }, { new: false, session });
        if (!before) throw Object.assign(new Error(`${item.name} could not be returned to inventory.`), { status: 409 });
        const oldVariant = before.variants.find((variant) => String(variant._id) === item.variantId);
        const returnKey = `return:${order._id}:${item.product}:${item.variantId}:${index}`;
        await StockMovement.updateOne({ idempotencyKey: returnKey }, { $setOnInsert: { product: item.product, variantId: item.variantId, order: order._id, quantity: item.quantity, previousQuantity: oldVariant.stock, updatedQuantity: oldVariant.stock + item.quantity, type: "return", idempotencyKey: returnKey, note: "Returned item received.", actor: { user: req.admin?._id || null, name: req.admin?.name || req.admin?.email || "Admin", email: req.admin?.email || "", role: "admin" } } }, { upsert: true, session });
      }
      const orderItemKeys = order.items.map((item) => `${item.product}:${item.variantId || ""}:${item.quantity}`).sort();
      const returnItemKeys = returnItems.map((item) => `${item.product}:${item.variantId || ""}:${item.quantity}`).sort();
      const returnedAllItems = returnItemKeys.length === orderItemKeys.length && returnItemKeys.every((key, index) => key === orderItemKeys[index]);
      if (returnedAllItems) order.stockAdjusted = false;
      order.returnRequest.status = "completed";
      order.returnRequest.reviewedAt = new Date();
      await order.save({ session });
      completedNow = true;
    });

    if (completedNow) await Notification.create({ user: order.user, type: "order", title: "Return completed · Wallet credited", message: `Your return for order ${order.orderId} has been received and completed. ${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(order.returnRequest.walletCreditedAmount)} has been added to your MENZO wallet.` }).catch((error) => console.error("Could not notify customer about completed return:", error));
    return res.json({ order });
  } catch (e) {
    return fail(res, e.status || 500, e.message || "Could not complete return.");
  } finally {
    await session.endSession();
  }
});

router.post("/admin/:id/refund", requireAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  let order;
  let creditedNow = false;
  try {
    await session.withTransaction(async () => {
      order = await Order.findById(req.params.id).session(session);
      if (!order) throw Object.assign(new Error("Order not found."), { status: 404 });
      if (order.paymentMethod !== "razorpay") throw Object.assign(new Error("Only online Razorpay payments can be refunded to the wallet here."), { status: 409 });
      if (order.status !== "Cancelled") throw Object.assign(new Error("Cancel the order before issuing its refund."), { status: 409 });
      if (order.paymentStatus === "wallet_refunded") return;
      if (order.paymentStatus !== "refund_pending") throw Object.assign(new Error("No pending online refund is available for this order."), { status: 409 });

      const captured = order.payments.some((payment) => payment.status === "captured" && payment.providerPaymentId);
      if (!captured) throw Object.assign(new Error("Verified captured payment record not found."), { status: 409 });

      const idempotencyKey = `online-wallet-refund:${order._id}`;
      let transaction = await WalletTransaction.findOne({ idempotencyKey }).session(session);
      if (!transaction) {
        const balance = await walletLedgerBalance(order.user, session);
        const amount = round(order.total);
        const updatedUser = await User.updateOne({ _id: order.user }, { $set: { walletBalance: round(balance + amount) } }, { session });
        if (updatedUser.modifiedCount !== 1) throw Object.assign(new Error("Customer account not found."), { status: 404 });
        [transaction] = await WalletTransaction.create([{
          user: order.user,
          order: order._id,
          type: "wallet_refund",
          amount,
          description: `Online payment refund for cancelled order ${order.orderId}`,
          idempotencyKey,
        }], { session });
        creditedNow = true;
      }
      order.paymentStatus = "wallet_refunded";
      order.refundClaimedAt = undefined;
      await order.save({ session });
    });

    if (creditedNow) await Notification.create({
      user: order.user,
      type: "order",
      title: "Cancellation refund added to wallet",
      message: `${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(order.total)} for cancelled order ${order.orderId} has been added to your MENZO wallet.`,
    }).catch((error) => console.error("Could not notify customer about wallet refund:", error));
    return res.json({ order, walletCredit: { amount: order.total } });
  } catch (e) {
    return fail(res, e.status || 500, e.message || "Could not credit the refund to the customer wallet.");
  } finally {
    await session.endSession();
  }
});

router.get("/admin/inventory", requireAdmin, async (req, res) => {
  try {
    const query = { isDeleted: false };
    const search = String(req.query.search || "").trim().slice(0, 80);
    if (search) query.name = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    if (typeof req.query.category === "string" && mongoose.isValidObjectId(req.query.category)) query.category = req.query.category;
    if (["published", "unpublished"].includes(req.query.productStatus)) query.isPublished = req.query.productStatus === "published";

    const from = String(req.query.from || "");
    const to = String(req.query.to || "");
    const dateQuery = {};
    if (from) {
      const date = new Date(`${from}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime())) return fail(res, 400, "Invalid inventory start date.");
      dateQuery.$gte = date;
    }
    if (to) {
      const date = new Date(`${to}T23:59:59.999Z`);
      if (Number.isNaN(date.getTime())) return fail(res, 400, "Invalid inventory end date.");
      dateQuery.$lte = date;
    }
    if (from && to && new Date(`${from}T00:00:00.000Z`) > new Date(`${to}T23:59:59.999Z`)) return fail(res, 400, "Start date must be on or before end date.");

    const hasDateFilter = Boolean(from || to);
    const movementFilter = hasDateFilter ? { createdAt: dateQuery } : {};
    const [products, movementTotals, latestMovements, dateMovements, categories, variantColors, productColors] = await Promise.all([
      Product.find(query).select("name stock sku sizes variants category isPublished updatedAt images").populate("category", "name").sort({ name: 1 }).lean(),
      StockMovement.aggregate([
        { $group: {
          _id: { product: "$product", variantId: "$variantId" },
          sold: { $sum: { $cond: [{ $in: ["$type", ["sale", "order"]] }, { $abs: "$quantity" }, 0] } },
          restored: { $sum: { $cond: [{ $in: ["$type", ["cancel", "return"]] }, "$quantity", 0] } },
        } },
      ]),
      StockMovement.aggregate([
        { $sort: { createdAt: -1 } },
        { $group: { _id: { product: "$product", variantId: "$variantId" }, date: { $first: "$createdAt" } } },
      ]),
      hasDateFilter ? StockMovement.find(movementFilter).select("product variantId").lean() : Promise.resolve([]),
      Category.find({ isDeleted: false }).select("name").sort({ name: 1 }).lean(),
      Product.distinct("variants.color", { isDeleted: false }),
      Product.distinct("colors", { isDeleted: false }),
    ]);
    const totalsByVariant = new Map(movementTotals.map((movement) => [`${movement._id.product}:${movement._id.variantId}`, movement]));
    const lastDateByVariant = new Map(latestMovements.map((movement) => [`${movement._id.product}:${movement._id.variantId}`, movement.date]));
    const dateKeys = new Set(dateMovements.map((movement) => `${movement.product}:${movement.variantId || ""}`));
    const stockStatus = String(req.query.variantStatus || req.query.stockStatus || "all");
    const sizeFilter = String(req.query.size || "").trim().toUpperCase();
    const colorFilter = String(req.query.color || "").trim().toLowerCase();
    const lowOnly = ["1", "true"].includes(String(req.query.lowStock || ""));
    const outOnly = ["1", "true"].includes(String(req.query.outOfStock || ""));
    const result = products.map((product) => {
      const availableStock = product.stock || 0;
      const variants = getVariants(product).map((variant) => {
        const movement = totalsByVariant.get(`${product._id}:${variant._id}`);
        const soldQuantity = Math.max(0, (movement?.sold || 0) - (movement?.restored || 0));
        const lastInventoryDate = lastDateByVariant.get(`${product._id}:${variant._id}`) || null;
        return { ...variant, availableStock: variant.stock, soldQuantity, totalStock: variant.stock + soldQuantity, lastInventoryDate };
      }).filter((variant) => {
        const isLow = variant.availableStock > 0 && variant.availableStock <= 5;
        const isOut = variant.availableStock === 0;
        if (sizeFilter === "one-size" && variant.size) return false;
        if (sizeFilter && sizeFilter !== "one-size" && variant.size !== sizeFilter) return false;
        if (colorFilter && String(variant.color || "").toLowerCase() !== colorFilter) return false;
        if (stockStatus === "in_stock" && (isLow || isOut)) return false;
        if (stockStatus === "low_stock" && !isLow) return false;
        if (stockStatus === "out_of_stock" && !isOut) return false;
        if (lowOnly && !isLow) return false;
        if (outOnly && !isOut) return false;
        if (hasDateFilter && !dateKeys.has(`${product._id}:${variant._id}`) && !(variant._id === variant.size && dateKeys.has(`${product._id}:`))) return false;
        return true;
      });
      return { ...product, sku: product.sku || `MZ-${String(product._id).toUpperCase()}`, availableStock, variants };
    }).filter((product) => product.variants.length > 0);
    const visibleVariants = result.flatMap((product) => product.variants);
    const colors = [...new Set([...variantColors, ...productColors].map((value) => String(value || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return res.json({ products: result, categories, filterOptions: { sizes: ["S", "M", "L"], colors }, summary: {
      products: new Set(result.map((product) => String(product._id))).size,
      lowStock: visibleVariants.filter((variant) => variant.availableStock > 0 && variant.availableStock <= 5).length,
      outOfStock: visibleVariants.filter((variant) => variant.availableStock === 0).length,
    } });
  } catch (error) {
    console.error("Could not load inventory:", error);
    return fail(res, 500, "Could not load inventory.");
  }
});
router.get("/admin/inventory/history", requireAdmin, async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const filter = {};
    const action = String(req.query.action || "");
    if (["sale", "order", "restock", "return", "damage", "admin", "cancel"].includes(action)) filter.type = action;
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from && !Number.isNaN(Date.parse(req.query.from))) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to && !Number.isNaN(Date.parse(req.query.to))) { const to = new Date(req.query.to); to.setHours(23, 59, 59, 999); filter.createdAt.$lte = to; }
      if (!Object.keys(filter.createdAt).length) delete filter.createdAt;
    }
    const search = String(req.query.search || "").trim().slice(0, 80);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      const matchingProducts = await Product.find({ $or: [{ name: regex }, { sku: regex }] }).distinct("_id");
      filter.$or = [{ "actor.name": regex }, { "actor.email": regex }, { note: regex }, { variantId: regex }, { product: { $in: matchingProducts } }];
      if (mongoose.isValidObjectId(search)) filter.$or.push({ product: search }, { order: search });
    }
    const [items, total] = await Promise.all([
      StockMovement.find(filter).populate("product", "name sku").populate("order", "orderId").populate("actor.user", "name email").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      StockMovement.countDocuments(filter),
    ]);
    return res.json({ items, total, page, pages: Math.ceil(total / limit), limit });
  } catch (error) {
    console.error("Could not load inventory history:", error);
    return fail(res, 500, "Could not load inventory history.");
  }
});

router.get("/admin/inventory/:productId/history", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) return fail(res, 400, "Invalid product.");
  const movements = await StockMovement.find({ product: req.params.productId }).sort({ createdAt: -1 }).limit(100).lean(); res.json({ movements });
});
router.post("/admin/inventory/:productId/adjust", requireAdmin, async (req, res) => {
  const validation = validateBody(schemas.inventoryAdjustment, req.body);
  if (!mongoose.isValidObjectId(req.params.productId) || !validation.success) return fail(res, 400, validation.success ? "Enter a valid product ID." : validation.message);
  const { delta, idempotencyKey, note, actionType, variantId } = validation.data;
  if (!["admin", "restock", "damage"].includes(actionType) || (actionType === "restock" && delta < 0) || (actionType === "damage" && delta > 0)) return fail(res, 400, "Choose a matching inventory action and quantity.");
  const session = await mongoose.startSession();
  try {
    let product;
    await session.withTransaction(async () => {
      const prior = await StockMovement.findOne({ idempotencyKey }).session(session);
      if (prior) { product = await Product.findById(req.params.productId).session(session); return; }
      let current = await Product.findById(req.params.productId).session(session);
      if (current && !current.variants?.length) { current.variants = getVariants(current); await current.save({ session }); }
      const variantFilter = { _id: variantId, stock: delta < 0 ? { $gte: -delta } : { $gte: 0 } };
      const condition = { _id: req.params.productId, variants: { $elemMatch: variantFilter }, ...(delta < 0 ? { stock: { $gte: -delta } } : {}) };
      const before = await Product.findOneAndUpdate(condition, { $inc: { stock: delta, "variants.$.stock": delta } }, { new: false, session });
      if (!before) throw Object.assign(new Error("Variant not found or stock would become negative."), { status: 409 });
      const oldVariant = before.variants.find((variant) => String(variant._id) === variantId);
      product = await Product.findById(before._id).session(session);
      await StockMovement.create([{ product: before._id, variantId, quantity: delta, previousQuantity: oldVariant.stock, updatedQuantity: oldVariant.stock + delta, type: actionType, idempotencyKey, note: String(note).slice(0, 300), actor: { user: req.admin._id, name: req.admin.name || req.admin.email, email: req.admin.email, role: "admin" } }], { session });
    });
    res.json({ product });
  } catch (e) { fail(res, e.status || 500, e.message || "Could not update stock."); }
  finally { await session.endSession(); }
});

module.exports = router;
