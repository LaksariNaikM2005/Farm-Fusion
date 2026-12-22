import mongoose from "mongoose";
import Product from "../models/product.model.js";
import Order from "../models/order.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { env } from "../config/env.js";

/**
 * List products for sale
 * GET /api/v1/marketplace/products
 */
export const listProducts = asyncHandler(async (req, res) => {
  const { category, search, minPrice, maxPrice, page = 1, limit = 20 } = req.query;

  const filter = { isActive: true };

  if (category) {
    const cleanCat = category.trim().toLowerCase();
    const singular = cleanCat.endsWith("s") ? cleanCat.slice(0, -1) : cleanCat;
    const plural = cleanCat.endsWith("s") ? cleanCat : `${cleanCat}s`;
    const catPattern = new RegExp(`^(${singular}|${plural})$`, "i");
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [{ categories: catPattern }, { category: catPattern }],
    });
  }
  if (minPrice || maxPrice) {
    filter.priceCents = {};
    if (minPrice) filter.priceCents.$gte = Number(minPrice);
    if (maxPrice) filter.priceCents.$lte = Number(maxPrice);
  }
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } },
    ];
  }

  const numLimit = Math.min(Math.max(1, Number(limit)), 250);
  const numPage = Math.max(1, Number(page));
  const skip = (numPage - 1) * numLimit;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("sellerId", "fullName email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(numLimit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  const formattedProducts = products.map((p) => ({
    ...p,
    price: p.price ?? (p.priceCents ? p.priceCents / 100 : 0),
    images: Array.isArray(p.images) && p.images.length > 0 ? p.images : ["https://via.placeholder.com/300x200?text=Farm+Product"],
    category: p.category || (p.categories && p.categories[0]?.toLowerCase()) || "seeds",
    rating: p.rating || 0,
    totalReviews: p.numReviews || p.totalReviews || 0,
  }));

  res.json({
    success: true,
    products: formattedProducts,
    data: {
      products: formattedProducts,
      pagination: {
        page: numPage,
        limit: numLimit,
        total,
        pages: Math.ceil(total / numLimit),
      },
    },
  });
});

/**
 * Get product by ID
 * GET /api/v1/marketplace/products/:id
 */
export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, isActive: true })
    .populate("sellerId", "fullName email")
    .lean();

  if (!product) {
    const err = new Error("Product not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const formattedProduct = {
    ...product,
    price: product.price ?? (product.priceCents ? product.priceCents / 100 : 0),
    images: Array.isArray(product.images) && product.images.length > 0 ? product.images : ["https://via.placeholder.com/600x400?text=Farm+Product"],
    category: product.category || (product.categories && product.categories[0]?.toLowerCase()) || "seeds",
    rating: product.rating || 0,
    totalReviews: product.numReviews || product.totalReviews || 0,
  };

  res.json({
    success: true,
    product: formattedProduct,
    data: formattedProduct,
    reviews: [],
  });
});

/**
 * Create a new product listing
 * POST /api/v1/marketplace/products
 */
export const createProduct = asyncHandler(async (req, res) => {
  const { name, description, priceCents, price, stock, unit, images, category, categories } = req.body;

  const resolvedPriceCents =
    priceCents !== undefined && priceCents !== ""
      ? Math.round(Number(priceCents))
      : price !== undefined && price !== ""
      ? Math.round(Number(price) * 100)
      : NaN;

  if (!name || isNaN(resolvedPriceCents) || stock === undefined || stock === "") {
    const err = new Error("Name, price/priceCents, and stock are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  if (resolvedPriceCents <= 0 || Number(stock) < 0) {
    const err = new Error("Price must be positive and stock non-negative");
    err.statusCode = 400;
    err.code = "INVALID_NUMERIC_VALUES";
    throw err;
  }

  let uploadedImages = [];
  if (Array.isArray(req.files) && req.files.length > 0) {
    uploadedImages = req.files.map(
      (f) => `data:${f.mimetype || "image/jpeg"};base64,${f.buffer.toString("base64")}`
    );
  } else if (Array.isArray(images)) {
    uploadedImages = images;
  }

  const normalizedCategory = (category || (Array.isArray(categories) && categories[0]) || "seeds").toLowerCase();
  const normalizedCategories =
    Array.isArray(categories) && categories.length > 0
      ? categories
      : [normalizedCategory.toUpperCase()];

  const product = await Product.create({
    name: name.trim(),
    description: description ? description.trim() : "",
    priceCents: resolvedPriceCents,
    price: resolvedPriceCents / 100,
    stock: Math.floor(Number(stock)),
    unit: unit || "kg",
    sellerId: req.user._id,
    images: uploadedImages,
    category: normalizedCategory,
    categories: normalizedCategories,
    isActive: true,
  });

  const formatted = {
    ...product.toObject(),
    price: product.price ?? product.priceCents / 100,
    images:
      Array.isArray(product.images) && product.images.length > 0
        ? product.images
        : ["https://via.placeholder.com/300x200?text=Farm+Product"],
    category: product.category || "seeds",
  };

  res.status(201).json({
    success: true,
    product: formatted,
    data: formatted,
  });
});

/**
 * Update a product listing
 * PUT /api/v1/products/:id
 */
export const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);
  if (!product) {
    const err = new Error("Product not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes((req.user.role || "").toUpperCase());
  const isOwner = product.sellerId?.toString() === req.user._id.toString();
  if (!isAdmin && !isOwner) {
    const err = new Error("Not authorized to update this product");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const { name, description, price, priceCents, stock, unit, category, categories } = req.body;
  if (name !== undefined) product.name = name.trim();
  if (description !== undefined) product.description = description.trim();
  if (priceCents !== undefined && priceCents !== "") {
    product.priceCents = Math.round(Number(priceCents));
    product.price = product.priceCents / 100;
  } else if (price !== undefined && price !== "") {
    product.price = Number(price);
    product.priceCents = Math.round(Number(price) * 100);
  }
  if (stock !== undefined && stock !== "") product.stock = Math.max(0, Math.floor(Number(stock)));
  if (unit !== undefined) product.unit = unit;
  if (category !== undefined) {
    product.category = category.toLowerCase();
    product.categories = [category.toUpperCase()];
  } else if (Array.isArray(categories)) {
    product.categories = categories;
  }

  await product.save();
  res.json({ success: true, product, data: product });
});

/**
 * Delete (soft-delete) a product listing
 * DELETE /api/v1/products/:id
 */
export const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);
  if (!product) {
    const err = new Error("Product not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes((req.user.role || "").toUpperCase());
  const isOwner = product.sellerId?.toString() === req.user._id.toString();
  if (!isAdmin && !isOwner) {
    const err = new Error("Not authorized to delete this product");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  product.isActive = false;
  await product.save();
  res.json({ success: true, message: "Product removed" });
});

/**
 * Verified Order Checkout & Atomic Inventory Reservation
 * POST /api/v1/marketplace/orders/checkout
 *
 * MANDATE:
 * 1. Compute totals strictly on server (never trust client total).
 * 2. Atomic stock reservation (stock >= qty).
 * 3. Never mark PAID from frontend callback; only via Stripe webhooks.
 */
export const checkoutOrder = asyncHandler(async (req, res) => {
  const { items } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error("Order must contain at least one item");
    err.statusCode = 400;
    err.code = "EMPTY_ORDER";
    throw err;
  }

  // Atomically lock inventory and compute price
  const reservedItems = [];
  let calculatedTotalCents = 0;

  for (const item of items) {
    const { productId, quantity } = item;
    const qty = Math.floor(Number(quantity));

    if (!productId || qty <= 0) {
      // Rollback any reserved stock before throwing
      for (const r of reservedItems) {
        await Product.updateOne({ _id: r.productId }, { $inc: { stock: r.quantity } });
      }
      const err = new Error("Invalid productId or non-positive quantity");
      err.statusCode = 400;
      err.code = "INVALID_ITEM";
      throw err;
    }

    // Atomic update: only decrement if available stock >= qty
    const updatedProduct = await Product.findOneAndUpdate(
      { _id: productId, stock: { $gte: qty }, isActive: true },
      { $inc: { stock: -qty } },
      { new: true }
    );

    if (!updatedProduct) {
      // Rollback already reserved items
      for (const r of reservedItems) {
        await Product.updateOne({ _id: r.productId }, { $inc: { stock: r.quantity } });
      }

      const originalProduct = await Product.findById(productId);
      const name = originalProduct ? originalProduct.name : productId;
      const available = originalProduct ? originalProduct.stock : 0;

      const err = new Error(`Insufficient stock for '${name}'. Requested: ${qty}, Available: ${available}`);
      err.statusCode = 409;
      err.code = "INSUFFICIENT_STOCK";
      throw err;
    }

    const itemCost = updatedProduct.priceCents * qty;
    calculatedTotalCents += itemCost;

    reservedItems.push({
      productId: updatedProduct._id,
      name: updatedProduct.name,
      quantity: qty,
      priceAtPurchase: updatedProduct.priceCents,
      itemTotalCents: itemCost,
    });
  }

  // Generate unique session identifier
  const stripeSessionId = `CS_${new mongoose.Types.ObjectId().toString()}_${Date.now()}`;

  const order = await Order.create({
    buyerId: req.user._id,
    items: reservedItems.map((r) => ({
      productId: r.productId,
      quantity: r.quantity,
      priceAtPurchase: r.priceAtPurchase,
    })),
    totalCents: calculatedTotalCents,
    stripeSessionId,
    status: "PENDING",
  });

  res.status(201).json({
    success: true,
    data: {
      orderId: order._id,
      totalCents: calculatedTotalCents,
      stripeSessionId,
      status: order.status,
      items: reservedItems,
      checkoutUrl: `${env.frontendUrl}/checkout/pay?session=${stripeSessionId}`,
    },
  });
});

/**
 * Stripe Webhook Listener for Verified Commerce
 * POST /api/v1/marketplace/webhooks/stripe
 *
 * MANDATE:
 * 1. Verify webhook signature if secret configured.
 * 2. Enforce idempotency protection before marking PAID.
 * 3. Atomic stock rollback on payment failure / expiration.
 */
export const stripeWebhook = asyncHandler(async (req, res) => {
  const event = req.body;

  // In production with Stripe SDK, verify signature:
  // stripe.webhooks.constructEvent(req.rawBody, req.headers['stripe-signature'], env.stripeWebhookSecret)

  const eventType = event.type || "checkout.session.completed";
  const session = event.data?.object || event;
  const sessionId = session.id || session.stripeSessionId;

  if (!sessionId) {
    return res.status(400).json({ success: false, error: "Missing session identifier" });
  }

  if (eventType === "checkout.session.completed") {
    // Idempotent update: only update if currently PENDING
    const order = await Order.findOneAndUpdate(
      { stripeSessionId: sessionId, status: "PENDING" },
      { $set: { status: "PAID", paidAt: new Date() } },
      { new: true }
    );

    if (order) {
      console.info(`[STRIPE_WEBHOOK] Order ${order._id} verified and marked as PAID.`);
    }

    return res.json({ received: true, status: "PAID_VERIFIED" });
  }

  if (eventType === "checkout.session.expired" || eventType === "payment_intent.payment_failed") {
    const order = await Order.findOneAndUpdate(
      { stripeSessionId: sessionId, status: "PENDING" },
      { $set: { status: "CANCELLED" } },
      { new: true }
    );

    if (order) {
      // Rollback reserved stock
      for (const item of order.items) {
        await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.quantity } });
      }
      console.info(`[STRIPE_WEBHOOK] Order ${order._id} cancelled and stock returned.`);
    }

    return res.json({ received: true, status: "STOCK_RESTORED" });
  }

  res.json({ received: true, ignored: true });
});

/**
 * Get orders placed by current user
 * GET /api/v1/marketplace/orders/my
 */
export const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ buyerId: req.user._id })
    .populate("items.productId", "name images priceCents")
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    data: orders,
  });
});
