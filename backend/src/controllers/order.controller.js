import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import Stripe from "stripe";

const stripeKey = process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY !== "sk_test_your_stripe_secret_key"
  ? process.env.STRIPE_SECRET_KEY
  : "sk_test_dummy";

const stripe = new Stripe(stripeKey);

// POST /api/v1/orders/checkout-session
export const createCheckoutSession = asyncHandler(async (req, res) => {
  const { items, shippingAddress } = req.body;
  const userId = req.user._id || req.user.id;

  if (!items || items.length === 0) {
    const err = new Error("No items in order");
    err.statusCode = 400;
    throw err;
  }

  const lineItems = await Promise.all(
    items.map(async (item) => {
      const product = await Product.findById(item.productId || item.product);
      if (!product) {
        const error = new Error(`Product ${item.productId} not found`);
        error.statusCode = 400;
        throw error;
      }
      if (product.stock < item.quantity) {
        const error = new Error(`Insufficient stock for ${product.name}`);
        error.statusCode = 400;
        throw error;
      }
      const price = product.price || (product.priceCents ? product.priceCents / 100 : 100);
      return {
        price_data: {
          currency: "inr",
          product_data: {
            name: product.name,
            images: product.images?.slice(0, 1) || [],
            description: (product.description || "").slice(0, 100),
          },
          unit_amount: Math.round(price * 100),
        },
        quantity: item.quantity,
      };
    })
  );

  // Fallback for local development without real Stripe keys
  if (!process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY === "sk_test_your_stripe_secret_key" || process.env.STRIPE_SECRET_KEY === "sk_test_dummy") {
    const orderItems = await Promise.all(
      items.map(async (item) => {
        const product = await Product.findById(item.productId || item.product);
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
      })
    );

    const totalAmount = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const order = await Order.create({
      buyerId: userId,
      buyer: userId,
      items: orderItems,
      totalAmount,
      totalCents: Math.round(totalAmount * 100),
      paymentId: "dummy_payment_" + Date.now(),
      paymentStatus: "paid",
      status: "confirmed",
      shippingAddress,
    });

    const clientUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5173";
    return res.json({
      success: true,
      isFallback: true,
      url: `${clientUrl}/farmer/orders?success=true&order_id=${order._id}`,
      orderId: order._id,
    });
  }

  const clientUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5173";
  const session = await stripe.checkout.sessions.create({
    payment_method_types: ["card"],
    line_items: lineItems,
    mode: "payment",
    success_url: `${clientUrl}/farmer/orders?success=true&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${clientUrl}/farmer/cart?cancelled=true`,
    metadata: { userId: userId.toString(), shippingAddress: JSON.stringify(shippingAddress) },
  });

  res.json({ success: true, sessionId: session.id, url: session.url });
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
