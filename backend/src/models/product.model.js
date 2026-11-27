import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: { type: String },
    priceCents: { type: Number }, // cents
    price: { type: Number }, // rupees
    originalPrice: { type: Number },
    stock: { type: Number, required: true, min: 0 },
    unit: { type: String, default: "kg" },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    images: [{ type: String }],
    category: { type: String, default: "seeds" },
    categories: [{ type: String }],
    rating: { type: Number, default: 0 },
    numReviews: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

productSchema.pre("save", function () {
  if (this.price && !this.priceCents) this.priceCents = Math.round(this.price * 100);
  if (this.priceCents && !this.price) this.price = this.priceCents / 100;
  if (this.category && (!this.categories || this.categories.length === 0)) this.categories = [this.category];
  if (this.seller && !this.sellerId) this.sellerId = this.seller;
  if (this.sellerId && !this.seller) this.seller = this.sellerId;
});

export default mongoose.model("Product", productSchema);
