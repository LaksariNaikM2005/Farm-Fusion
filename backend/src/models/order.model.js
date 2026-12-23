import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    items: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: { type: String },
        quantity: { type: Number, required: true, min: 1 },
        priceAtPurchase: { type: Number }, // cents
        price: { type: Number }, // rupees
        image: { type: String },
      },
    ],
    totalCents: { type: Number },
    totalAmount: { type: Number },
    stripeSessionId: { type: String },
    paymentId: { type: String },
    paymentMethod: {
      type: String,
      enum: ["UNSELECTED", "ONLINE_UPI", "COD", "CARD"],
      default: "UNSELECTED",
    },
    upiApp: {
      type: String,
      enum: ["BHIM", "PHONEPE", "PAYTM", null],
      default: null,
    },
    upiId: { type: String, trim: true },
    paymentRef: { type: String, trim: true },
    paidAt: { type: Date },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "cod_pending", "awaiting_verification", "PENDING", "PAID", "CANCELLED"],
      default: "pending",
    },
    status: {
      type: String,
      enum: ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "PENDING", "PAID", "CANCELLED"],
      default: "pending",
    },
    shippingAddress: {
      street: { type: String },
      city: { type: String },
      state: { type: String },
      pincode: { type: String },
      phone: { type: String },
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

orderSchema.pre("save", function () {
  if (this.buyer && !this.buyerId) this.buyerId = this.buyer;
  if (this.buyerId && !this.buyer) this.buyer = this.buyerId;
  if (this.totalAmount && !this.totalCents) this.totalCents = Math.round(this.totalAmount * 100);
  if (this.totalCents && !this.totalAmount) this.totalAmount = this.totalCents / 100;
});

export default mongoose.model("Order", orderSchema);
