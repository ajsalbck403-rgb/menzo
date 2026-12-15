const { z } = require("zod");

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Enter a valid ID.");
const amountInput = z.union([
  z.number().finite().refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Amount can have up to 2 decimal places."),
  z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid amount."),
]);
const numericStock = z.union([
  z.number().int("Stock must be a whole number.").min(0, "Stock cannot be negative.").max(100000, "Stock cannot exceed 100000."),
  z.string().trim().regex(/^\d+$/, "Stock must be a whole number."),
]);

const schemas = {
  register: z.object({
    name: z.string().trim().min(2, "Enter a name with at least 2 characters.").max(60, "Name must be 60 characters or fewer."),
    email: z.string().trim().email("Enter a valid email address.").max(254, "Email is too long."),
    phone: z.string().trim().min(9, "Enter a valid mobile number.").max(20, "Enter a valid mobile number."),
    password: z.string().min(8, "Password must contain at least 8 characters and one number.").max(128, "Password must be 128 characters or fewer."),
  }),
  login: z.object({
    email: z.string().trim().email("Enter a valid email address.").max(254, "Email is too long."),
    password: z.string().min(1, "Enter your password.").max(256, "Password is too long."),
  }),
  category: z.object({
    name: z.string().trim().min(2, "Category name must be at least 2 characters.").max(40, "Category name must be 40 characters or fewer."),
    description: z.string().trim().max(200, "Description can be up to 200 characters.").optional().default(""),
  }),
  product: z.object({
    name: z.string().trim().min(2, "Product name must be 2 to 120 characters.").max(120, "Product name must be 2 to 120 characters."),
    description: z.string().trim().min(10, "Description must be 10 to 2000 characters.").max(2000, "Description must be 10 to 2000 characters."),
    highlights: z.array(z.string()).max(8, "Add up to 8 highlights.").optional().default([]),
    sizes: z.array(z.enum(["S", "M", "L"])).max(3, "Choose valid product sizes: S, M, or L.").optional().default([]),
    variants: z.array(z.object({
      _id: z.string().max(100).optional(),
      variantId: z.string().max(100).optional(),
      size: z.enum(["", "S", "M", "L"]).optional(),
      color: z.string().max(60).optional(),
      attributes: z.record(z.string(), z.string()).optional(),
      stock: numericStock,
    })).max(100, "A product can have up to 100 variants.").optional().default([]),
    price: amountInput,
    discountPrice: z.union([amountInput, z.literal(""), z.null()]).optional(),
    category: objectId,
    stock: numericStock,
    images: z.array(z.string().min(1, "Each image must be a valid upload path.")).min(1, "Add at least one product image.").max(8, "Add up to 8 product images."),
    isPublished: z.boolean().optional(),
  }),
  cartAdd: z.object({
    productId: objectId,
    variantId: z.string().trim().min(1, "Choose a product variant.").max(100, "Invalid product variant."),
    quantity: z.number().int("Quantity must be a whole number.").min(1, "Quantity must be at least 1.").max(5, "You can buy up to 5 of this product.").optional().default(1),
  }),
  cartQuantity: z.object({
    quantity: z.number().int("Quantity must be a whole number.").min(1, "Quantity must be at least 1.").max(5, "You can buy up to 5 of this product."),
  }),
  quote: z.object({
    paymentMethod: z.enum(["cod", "razorpay", "wallet"]).optional().default("cod"),
    couponCode: z.string().trim().max(30, "Coupon code is too long.").optional().default(""),
  }),
  checkout: z.object({
    addressId: objectId,
    paymentMethod: z.enum(["cod", "razorpay", "wallet"], "Choose a valid payment method."),
    idempotencyKey: z.string().min(8, "Checkout key is invalid. Please retry checkout.").max(128, "Checkout key is too long."),
    couponCode: z.string().trim().max(30, "Coupon code is too long.").optional().default(""),
  }),
  cancelOrder: z.object({ reason: z.string().trim().max(500, "Cancellation reason can be up to 500 characters.").optional().default("") }),
  returnOrder: z.object({ reason: z.string().trim().min(1, "A return reason is required.").max(500, "Return reason can be up to 500 characters."), itemIndexes: z.array(z.number().int().nonnegative()).min(1, "Choose at least one product to return.").max(100, "Too many products selected.").optional() }),
  inventoryAdjustment: z.object({
    delta: z.number().int("Stock change must be a whole number.").min(-100000).max(100000).refine((value) => value !== 0, "Stock change cannot be zero."),
    variantId: z.string().trim().min(1, "Choose a product variant.").max(100, "Invalid product variant."),
    idempotencyKey: z.string().min(8, "Stock update key is invalid.").max(128, "Stock update key is too long."),
    actionType: z.enum(["admin", "restock", "damage"]).optional().default("admin"),
    note: z.string().max(500, "Stock note can be up to 500 characters.").optional().default(""),
  }),
  coupon: z.object({
    code: z.string().trim().min(3, "Coupon code must be 3–30 characters.").max(30, "Coupon code must be 3–30 characters."),
    type: z.enum(["percent", "fixed"], "Choose a percent or fixed discount."),
    value: amountInput,
    minSubtotal: amountInput.optional().default(0),
    maxDiscount: z.union([amountInput, z.literal(""), z.null()]).optional().default(null),
    startsAt: z.union([z.string().max(40), z.null()]).optional().default(null),
    expiresAt: z.union([z.string().max(40), z.null()]).optional().default(null),
    isActive: z.boolean().optional().default(true),
  }),
  paymentVerification: z.object({
    razorpay_order_id: z.string().min(1, "Payment order ID is required.").max(100),
    razorpay_payment_id: z.string().min(1, "Payment ID is required.").max(100),
    razorpay_signature: z.string().min(1, "Payment signature is required.").max(256),
  }),
  orderStatus: z.object({
    status: z.enum(["Pending", "Confirmed", "Shipped", "Out for Delivery", "Delivered", "Cancelled"], "Choose a valid order status."),
  }),
  returnDecision: z.object({ decision: z.enum(["accepted", "rejected"], "Choose accept or reject.") }),
  tracking: z.object({
    courier: z.string().trim().max(100, "Courier name can be up to 100 characters.").optional().default(""),
    number: z.string().trim().max(100, "Tracking number can be up to 100 characters.").optional().default(""),
    url: z.string().trim().max(500, "Tracking link can be up to 500 characters.").optional().default("").refine((value) => !value || /^https?:\/\//i.test(value), "Enter a valid http or https tracking link."),
  }),
  review: z.object({
    productId: objectId,
    rating: z.number().int("Choose a rating from 1 to 5 stars.").min(1).max(5),
    comment: z.string().trim().min(5, "Review must be between 5 and 1,000 characters.").max(1000, "Review must be between 5 and 1,000 characters."),
  }),
  reviewDecision: z.object({ status: z.enum(["approved", "rejected"], "Choose approve or reject.") }),
};

const validateBody = (schema, body) => {
  const result = schema.safeParse(body);
  if (result.success) return { success: true, data: result.data };
  const issue = result.error.issues[0];
  const field = issue.path.length ? String(issue.path.at(-1)) : "Request body";
  const message = issue.code === "invalid_type"
    ? `${field === "Request body" ? field : field[0].toUpperCase() + field.slice(1)} has an invalid value.`
    : issue.message;
  return { success: false, message };
};

module.exports = { schemas, validateBody };
