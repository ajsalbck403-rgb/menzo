const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const Coupon = require("../models/couponModel");
const { getVariantById } = require("../utils/productRules");
const { roundMoney } = require("../utils/money");

const shippingFee = Number(process.env.DELIVERY_FEE || 0);
const freeAbove = Number(process.env.FREE_DELIVERY_ABOVE || 999);
const requestError = (status, message) => Object.assign(new Error(message), { status });

async function priceCart(userId, couponCode = "", paymentMethod = "cod") {
  const cart = await Cart.findOne({ user: userId });
  if (!cart?.items.length) throw requestError(400, "Your cart is empty.");
  const items = [];
  for (const row of cart.items) {
    const product = await Product.findOne({ _id: row.product, isDeleted: false, isPublished: true }).populate("category", "isDeleted");
    if (!product || !product.category || product.category.isDeleted || product.stock < row.quantity) {
      throw requestError(409, `${product?.name || "An item"} is unavailable or has insufficient stock.`);
    }
    const unitPrice = product.discountPrice ?? product.price;
    const variant = getVariantById(product, row.variantId, row.size, row.color);
    if (!variant || variant.stock < row.quantity) throw requestError(409, `${product.name} variant is unavailable or has insufficient stock.`);
    items.push({ product: product._id, name: product.name, image: product.images[0] || "", size: variant.size, color: variant.color, variantId: variant._id, unitPrice, quantity: row.quantity, lineTotal: roundMoney(unitPrice * row.quantity) });
  }
  await assertOrderStockAvailable({ items });
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const code = couponCode.trim().toUpperCase();
  let discount = 0;
  let appliedCoupon = "";
  let couponError = "";
  if (code) {
    const coupon = await Coupon.findOne({ code }).lean();
    const now = new Date();
    const validWindow = coupon?.isActive && (!coupon.startsAt || coupon.startsAt <= now) && (!coupon.expiresAt || coupon.expiresAt >= now);
    if (validWindow && subtotal >= (coupon.minSubtotal || 0)) {
      discount = coupon.type === "percent"
        ? roundMoney(Math.min(subtotal * coupon.value / 100, coupon.maxDiscount || Infinity))
        : Math.min(subtotal, coupon.value);
      appliedCoupon = code;
    } else if (!coupon && code === "MENZO20") {
      discount = roundMoney(Math.min(subtotal * 0.2, 1000));
      appliedCoupon = code;
    } else {
      couponError = validWindow ? `Add at least ₹${Number(coupon.minSubtotal).toLocaleString("en-IN")} to use this coupon.` : "That coupon code is not valid or has expired.";
    }
  }
  const shipping = paymentMethod === "cod" && subtotal < freeAbove ? shippingFee : 0;
  return { items, subtotal, discount, couponCode: appliedCoupon, couponError, shipping, total: roundMoney(subtotal - discount + shipping) };
}

async function assertOrderStockAvailable(order, session = null) {
  const byProduct = new Map();
  for (const item of order.items) {
    const productId = String(item.product);
    const group = byProduct.get(productId) || { quantity: 0, items: [] };
    group.quantity += Number(item.quantity || 0);
    group.items.push(item);
    byProduct.set(productId, group);
  }
  for (const [productId, group] of byProduct) {
    let productQuery = Product.findOne({ _id: productId, isDeleted: false, isPublished: true });
    if (session) productQuery = productQuery.session(session);
    const product = await productQuery;
    let categoryQuery = product ? Category.findOne({ _id: product.category, isDeleted: false }).select("_id") : null;
    if (categoryQuery && session) categoryQuery = categoryQuery.session(session);
    const activeCategory = categoryQuery ? await categoryQuery.lean() : null;
    if (!product || !activeCategory) throw requestError(409, `${group.items[0].name} is no longer available because its category is inactive.`);
    if (product.stock < group.quantity) throw requestError(409, `${group.items[0].name} no longer has enough total stock. Refresh the cart and try again.`);
    const byVariant = new Map();
    for (const item of group.items) {
      const variant = getVariantById(product, item.variantId, item.size, item.color);
      const variantId = String(variant?._id || "");
      const requested = byVariant.get(variantId) || { variant, quantity: 0, item };
      requested.quantity += Number(item.quantity || 0);
      byVariant.set(variantId, requested);
    }
    for (const { variant, quantity, item } of byVariant.values()) {
      if (!variant || variant.stock < quantity) throw requestError(409, `${item.name} (${[item.size, item.color].filter(Boolean).join(" · ") || "variant"}) no longer has enough stock. Refresh the cart and try again.`);
    }
  }
}

module.exports = { priceCart, assertOrderStockAvailable };
