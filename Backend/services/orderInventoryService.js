const Order = require("../models/orderModel");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const StockMovement = require("../models/stockMovementModel");
const { getVariants, getVariantById } = require("../utils/productRules");

const requestError = (status, message) => Object.assign(new Error(message), { status });

async function reserveOrderStock(orderId, session) {
  const order = await Order.findById(orderId).session(session);
  if (!order || order.stockAdjusted) return order;
  if (order.status === "Cancelled") throw requestError(409, "This order was cancelled and cannot reserve stock.");
  for (const item of order.items) {
    const currentProduct = await Product.findById(item.product).session(session);
    const activeCategory = currentProduct && await Category.findOne({ _id: currentProduct.category, isDeleted: false }).select("_id").session(session).lean();
    if (!currentProduct || !activeCategory || currentProduct.isDeleted || !currentProduct.isPublished) {
      throw requestError(409, `${item.name} is no longer available because its category or product is inactive.`);
    }
    if (!currentProduct.variants?.length) {
      currentProduct.variants = getVariants(currentProduct);
      await currentProduct.save({ session });
    }
    const chosenVariant = getVariantById(currentProduct, item.variantId, item.size, item.color);
    if (!chosenVariant) throw requestError(409, `${item.name} variant is no longer available.`);
    item.variantId = chosenVariant._id;
    const before = await Product.findOneAndUpdate(
      { _id: item.product, stock: { $gte: item.quantity }, variants: { $elemMatch: { _id: item.variantId, stock: { $gte: item.quantity } } } },
      { $inc: { stock: -item.quantity, "variants.$.stock": -item.quantity } },
      { new: false, session },
    );
    if (!before) throw requestError(409, `${item.name} is out of stock.`);
    const key = `order:${order._id}:${item.product}:${item.variantId}`;
    const beforeVariant = before.variants.find((variant) => String(variant._id) === item.variantId);
    await StockMovement.updateOne({ idempotencyKey: key }, { $setOnInsert: {
      product: item.product,
      variantId: item.variantId,
      order: order._id,
      quantity: -item.quantity,
      previousQuantity: beforeVariant.stock,
      updatedQuantity: beforeVariant.stock - item.quantity,
      type: "sale",
      idempotencyKey: key,
      actor: { user: order.user, name: order.customer?.name || "Customer", email: order.customer?.email || "", role: "user" },
    } }, { upsert: true, session });
  }
  order.stockAdjusted = true;
  if (order.status === "Pending") order.status = "Confirmed";
  await order.save({ session });
  return order;
}

module.exports = { reserveOrderStock };
