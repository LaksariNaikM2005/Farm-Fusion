import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import Stripe from "stripe";

const stripeKey = process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY !== "sk_test_your_stripe_secret_key"
  ? process.env.STRIPE_SECRET_KEY
  : "sk_test_dummy";

const stripe = new Stripe(stripeKey);

const VALID_UPI_APPS = new Set(["BHIM", "PHONEPE", "PAYTM"]);

// POST /api/v1/orders/checkout-session (and POST /api/v1/orders)
export const createCheckoutSession = asyncHandler(async (req, res) => {
  const { items, shippingAddress, paymentMethod } = req.body;
  const userId = req.user._id || req.user.id;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error("No items in order");
    err.statusCode = 400;
    err.code = "EMPTY_ORDER";
    throw err;
  }

  // Validate stock atomically and compute authoritative server-side totals
  const orderItems = [];
  const reserved = [];
  try {
    for (const item of items) {
      const prodId = item.productId || item.product || item._id;
      const qty = Math.max(0, Math.floor(Number(item.quantity)));
      if (!prodId || qty <= 0) {
        const error = new Error("Invalid product ID or quantity in order");
        error.statusCode = 400;
        error.code = "INVALID_ITEM";
        throw error;
      }

      const product = await Product.findOneAndUpdate(
        { _id: prodId, isActive: { $ne: false }, stock: { $gte: qty } },
        { $inc: { stock: -qty } },
        { new: true }
      );

      if (!product) {
        const existing = await Product.findById(prodId);
        if (!existing) {
          const error = new Error(`Product ${prodId} not found`);
          error.statusCode = 404;
          error.code = "PRODUCT_NOT_FOUND";
          throw error;
        }
        const error = new Error(`Insufficient stock for ${existing.name}. Available: ${existing.stock}`);
        error.statusCode = 400;
        error.code = "INSUFFICIENT_STOCK";
        throw error;
      }

      reserved.push({ productId: product._id, quantity: qty });
      const price = Number(product.price ?? (product.priceCents ? product.priceCents / 100 : 0));
      if (!Number.isFinite(price) || price <= 0) {
        const error = new Error(`Invalid price configured for ${product.name}`);
        error.statusCode = 400;
        error.code = "INVALID_PRICE";
        throw error;
      }

      orderItems.push({
        productId: product._id,
        product: product._id,
        name: product.name,
        price,
        priceAtPurchase: Math.round(price * 100),
        quantity: qty,
        image: product.images?.[0] || "",
      });
    }
  } catch (err) {
    // Roll back any already-decremented stock
    for (const r of reserved) {
      await Product.findByIdAndUpdate(r.productId, { $inc: { stock: r.quantity } });
    }
    throw err;
  }

  const totalAmount = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const normalizedAddress = shippingAddress
    ? {
        street: String(shippingAddress.street || "").trim(),
        city: String(shippingAddress.city || "").trim(),
        state: String(shippingAddress.state || "").trim(),
        pincode: String(shippingAddress.pincode || "").trim(),
        phone: String(shippingAddress.phone || "").trim(),
      }
    : undefined;

  const order = await Order.create({
    buyerId: userId,
    buyer: userId,
    items: orderItems,
    totalAmount,
    totalCents: Math.round(totalAmount * 100),
    paymentMethod: paymentMethod === "COD" ? "COD" : paymentMethod === "ONLINE_UPI" ? "ONLINE_UPI" : "UNSELECTED",
    paymentStatus: paymentMethod === "COD" ? "cod_pending" : "pending",
    status: paymentMethod === "COD" ? "confirmed" : "pending",
    shippingAddress: normalizedAddress,
  });

  const clientUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5173";
  const paymentPath = `/farmer/payment?type=order&id=${order._id}`;

  return res.status(201).json({
    success: true,
    orderId: order._id,
    order,
    totalAmount,
    paymentPath,
    url: `${clientUrl}${paymentPath}`,
  });
});

// POST /api/v1/orders/:id/pay
export const confirmOrderPayment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { paymentMethod, upiApp, upiId, transactionRef } = req.body;
  const userId = (req.user._id || req.user.id).toString();

  const order = await Order.findById(id);
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const buyerId = (order.buyerId || order.buyer)?.toString();
  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes((req.user.role || "").toUpperCase());
  if (buyerId !== userId && !isAdmin) {
    const err = new Error("Not authorized to pay for this order");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  if (["cancelled", "CANCELLED"].includes(order.status)) {
    const err = new Error("Cannot complete payment for a cancelled order");
    err.statusCode = 400;
    err.code = "ORDER_CANCELLED";
    throw err;
  }

  const method = String(paymentMethod || "").toUpperCase();
  if (method === "COD") {
    order.paymentMethod = "COD";
    order.upiApp = null;
    order.paymentStatus = "cod_pending";
    order.status = "confirmed";
    order.paymentRef = order.paymentRef || `COD-${order._id.toString().slice(-8).toUpperCase()}`;
    await order.save();

    return res.json({
      success: true,
      message: "Order confirmed with Cash on Delivery",
      order,
    });
  }

  if (method === "ONLINE_UPI") {
    const app = String(upiApp || "").toUpperCase();
    if (!VALID_UPI_APPS.has(app)) {
      const err = new Error("Please select a valid UPI app: BHIM, PHONEPE, or PAYTM");
      err.statusCode = 400;
      err.code = "INVALID_UPI_APP";
      throw err;
    }

    const cleanRef = String(transactionRef || "").trim();
    const cleanUpiId = String(upiId || "").trim();

    if (cleanRef && cleanRef.length < 6) {
      const err = new Error("Transaction / UTR reference must be at least 6 characters");
      err.statusCode = 400;
      err.code = "INVALID_PAYMENT_REF";
      throw err;
    }

    order.paymentMethod = "ONLINE_UPI";
    order.upiApp = app;
    if (cleanUpiId) order.upiId = cleanUpiId;
    order.paymentRef = cleanRef || `${app}-${Date.now()}`;
    order.paymentId = order.paymentRef;

    if (cleanRef) {
      order.paymentStatus = "paid";
      order.paidAt = new Date();
      order.status = "confirmed";
    } else {
      order.paymentStatus = "awaiting_verification";
      order.status = "confirmed";
    }

    await order.save();
    return res.json({
      success: true,
      message: cleanRef
        ? `Payment recorded via ${app} UPI (${order.paymentRef})`
        : `${app} UPI payment initiated — awaiting confirmation`,
      order,
    });
  }

  const err = new Error("Invalid paymentMethod. Choose ONLINE_UPI or COD.");
  err.statusCode = 400;
  err.code = "INVALID_PAYMENT_METHOD";
  throw err;
});

// POST /api/v1/orders/webhook (Stripe)
export const stripeWebhook = asyncHandler(async (req, res) => {
  const sig = req.headers["stripe-signature"];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const lineItems = await stripe.checkout.sessions.listLineItems(session.id);

    const orderItems = await Promise.all(
      lineItems.data.map(async (item) => {
        const product = await Product.findOne({ name: item.description });
        if (product) {
          const price = product.price || (product.priceCents ? product.priceCents / 100 : 100);
          await Product.findByIdAndUpdate(product._id, { $inc: { stock: -item.quantity } });
          return {
            productId: product._id,
            product: product._id,
            name: product.name,
            price,
            priceAtPurchase: Math.round(price * 100),
            quantity: item.quantity,
            image: product.images?.[0] || "",
          };
        }
      })
    );

    const cleanItems = orderItems.filter(Boolean);
    const totalAmount = cleanItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

    await Order.create({
      buyerId: session.metadata.userId,
      buyer: session.metadata.userId,
      items: cleanItems,
      totalAmount,
      totalCents: Math.round(totalAmount * 100),
      paymentId: session.payment_intent || session.id,
      stripeSessionId: session.id,
      paymentStatus: "paid",
      status: "confirmed",
      shippingAddress: session.metadata.shippingAddress ? JSON.parse(session.metadata.shippingAddress) : undefined,
    });
  }

  res.json({ received: true });
});

// GET /api/v1/orders/my-orders
export const getMyOrders = asyncHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const orders = await Order.find({ $or: [{ buyer: userId }, { buyerId: userId }] })
    .sort({ createdAt: -1 })
    .populate("items.product")
    .populate("items.productId");
  res.json({ success: true, count: orders.length, orders });
});

// GET /api/v1/orders/:id
export const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("items.product")
    .populate("items.productId")
    .populate("buyer", "fullName email");
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }
  res.json({ success: true, order });
});
