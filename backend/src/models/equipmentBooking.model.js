import mongoose from "mongoose";

const equipmentBookingSchema = new mongoose.Schema(
  {
    equipmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Equipment", required: true },
    renterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    totalDays: { type: Number, required: true, min: 1 },
    dailyRateCents: { type: Number, required: true, min: 0 },
    needOperator: { type: Boolean, default: false },
    operatorChargeCents: { type: Number, default: 0, min: 0 },
    totalCents: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["PENDING", "CONFIRMED", "PAID", "ACTIVE", "COMPLETED", "CANCELLED"],
      default: "PENDING",
    },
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
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "cod_pending", "awaiting_verification"],
      default: "pending",
    },
    paidAt: { type: Date },
    stripePaymentIntentId: { type: String },
    stripeSessionId: { type: String, unique: true, sparse: true },
    deliveryAddress: {
      address: { type: String },
      district: { type: String },
      state: { type: String },
      pincode: { type: String },
    },
    notes: { type: String, trim: true },
    cancellationReason: { type: String },
  },
  { timestamps: true }
);

// Compound index for fast overlapping availability lookups
equipmentBookingSchema.index({
  equipmentId: 1,
  status: 1,
  startDate: 1,
  endDate: 1,
});

equipmentBookingSchema.index({ renterId: 1, createdAt: -1 });
equipmentBookingSchema.index({ ownerId: 1, createdAt: -1 });

export default mongoose.model("EquipmentBooking", equipmentBookingSchema);
