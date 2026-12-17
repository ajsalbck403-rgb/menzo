const mongoose = require("mongoose");
const Order = require("../models/orderModel");
const Product = require("../models/productModel");
const StockMovement = require("../models/stockMovementModel");
const { refundWalletPurchase, creditCancelledRazorpayOrderToWallet } = require("./walletService");
const { getVariants, getVariantById } = require("../utils/productRules");
const { createAdminNotification } = require("./adminNotificationService");

const lifecycleError = (status, message) => Object.assign(new Error(message), { status });

async function cancelCustomerOrder({ orderId, customerId, reason, customer }) {
  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      order = await Order.findOne({ _id: orderId, user: customerId }).session(session);
      if (!order || !["Pending", "Confirmed"].includes(order.status)) throw lifecycleError(409, "This order can no longer be cancelled.");
      if (order.stockAdjusted) {
        for (const item of order.items) {
          const before = await Product.findOneAndUpdate(
            { _id: item.product, variants: { $elemMatch: { _id: item.variantId, stock: { $gte: 0 } } } },
            { $inc: { stock: item.quantity, "variants.$.stock": item.quantity } },
            { new: false, session },
          );
          if (!before) throw lifecycleError(409, `${item.name} could not be restored to inventory.`);
          const oldVariant = before.variants.find((variant) => String(variant._id) === String(item.variantId));
          const idempotencyKey = `cancel:${order._id}:${item.product}:${item.variantId}`;
          await StockMovement.updateOne({ idempotencyKey }, { $setOnInsert: {
            product: item.product, variantId: item.variantId, order: order._id, quantity: item.quantity,
            previousQuantity: oldVariant.stock, updatedQuantity: oldVariant.stock + item.quantity,
            type: "cancel", idempotencyKey,
            actor: { user: customerId, name: customer.name || "Customer", email: customer.email || "", role: "user" },
          } }, { upsert: true, session });
        }
        order.stockAdjusted = false;
      }
      order.status = "Cancelled";
      order.cancelReason = reason;
      if (order.paymentMethod === "razorpay" && order.paymentStatus === "paid") await creditCancelledRazorpayOrderToWallet(order, session);
      else if (order.paymentMethod === "wallet" && order.paymentStatus === "paid") await refundWalletPurchase(order, session);
      else if (["pending", "failed"].includes(order.paymentStatus)) order.paymentStatus = "cancelled";
      await order.save({ session });
    });
    return order;
  } finally {
    await session.endSession();
  }
}

async function requestOrderReturn({ orderId, customerId, reason, itemIndexes }) {
  const order = await Order.findOne({ _id: orderId, user: customerId });
  if (!order) throw lifecycleError(404, "Order not found.");
  if (order.status !== "Delivered" || order.returnRequest.status !== "none") throw lifecycleError(409, "This order is not eligible for a return request.");
  const selectedIndexes = itemIndexes?.length ? [...new Set(itemIndexes)] : order.items.map((_, index) => index);
  if (!selectedIndexes.length || selectedIndexes.some((index) => index < 0 || index >= order.items.length)) throw lifecycleError(400, "Choose valid products from this order.");
  const selectedItems = selectedIndexes.map((index) => order.items[index]).map((item) => ({ product: item.product, name: item.name, image: item.image, size: item.size || "", color: item.color || "", variantId: item.variantId || "", unitPrice: item.unitPrice, quantity: item.quantity, lineTotal: item.lineTotal }));
  order.returnRequest = { reason: reason.slice(0, 500), items: selectedItems, status: "requested", requestedAt: new Date() };
  await order.save();
  const itemLabel = selectedItems.length === order.items.length ? "all products" : selectedItems.map((item) => item.name).join(", ");
  await createAdminNotification({ eventKey: `return-request:${order._id}`, type: "return", title: "Return request received", message: `${order.customer?.name || "A customer"} requested a return for ${itemLabel} on order ${order.orderId}.`, href: `/admin/orders/${order._id}`, order: order._id }).catch((error) => console.error("Could not create admin return notification:", error));
  return order;
}

const allowedTransitions = {
  Pending: ["Confirmed", "Cancelled"],
  Confirmed: ["Shipped", "Cancelled"],
  Shipped: ["Out for Delivery"],
  "Out for Delivery": ["Delivered"],
};

async function updateAdminOrderStatus({ orderId, status, admin }) {
  const session = await mongoose.startSession();
  let order;
  try {
    await session.withTransaction(async () => {
      order = await Order.findById(orderId).session(session);
      if (!order || !allowedTransitions[order.status]?.includes(status)) throw lifecycleError(409, "That status change is not allowed.");
      if (status === "Confirmed" && order.paymentMethod === "razorpay" && order.paymentStatus !== "paid") throw lifecycleError(409, "Confirm this order after payment is verified.");
      if (status === "Cancelled" && order.stockAdjusted) {
        for (const item of order.items) {
          let currentProduct = await Product.findById(item.product).session(session);
          if (currentProduct && !currentProduct.variants?.length) {
            currentProduct.variants = getVariants(currentProduct);
            await currentProduct.save({ session });
          }
          const variant = getVariantById(currentProduct, item.variantId, item.size, item.color);
          if (!variant) throw lifecycleError(409, `${item.name} variant could not be restored to inventory.`);
          item.variantId = variant._id;
          const before = await Product.findOneAndUpdate(
            { _id: item.product, variants: { $elemMatch: { _id: item.variantId } } },
            { $inc: { stock: item.quantity, "variants.$.stock": item.quantity } },
            { new: false, session },
          );
          if (!before) throw lifecycleError(409, `${item.name} could not be restored to inventory.`);
          const oldVariant = before.variants.find((entry) => String(entry._id) === String(item.variantId));
          const idempotencyKey = `admin-cancel:${order._id}:${item.product}:${item.variantId}`;
          await StockMovement.updateOne({ idempotencyKey }, { $setOnInsert: {
            product: item.product, variantId: item.variantId, order: order._id, quantity: item.quantity,
            previousQuantity: oldVariant.stock, updatedQuantity: oldVariant.stock + item.quantity,
            type: "cancel", idempotencyKey,
            actor: { user: admin._id, name: admin.name || admin.email, email: admin.email, role: "admin" },
          } }, { upsert: true, session });
        }
        order.stockAdjusted = false;
      }
      order.status = status;
      if (status === "Cancelled") {
        if (order.paymentMethod === "wallet" && order.paymentStatus === "paid") await refundWalletPurchase(order, session);
        else if (order.paymentMethod === "razorpay" && order.paymentStatus === "paid") await creditCancelledRazorpayOrderToWallet(order, session);
        else if (["pending", "failed"].includes(order.paymentStatus)) order.paymentStatus = "cancelled";
      }
      await order.save({ session });
      if (order.status === "Delivered" && order.paymentMethod === "cod") {
        order.paymentStatus = "paid";
        await order.save({ session });
      }
    });
    return order;
  } finally {
    await session.endSession();
  }
}

module.exports = { cancelCustomerOrder, requestOrderReturn, updateAdminOrderStatus };
