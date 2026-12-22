import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import Product from "../src/models/product.model.js";
import User from "../src/models/user.model.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, "../../ai-service/data/datasets/marketplace/agri_marketplace_products.json");

async function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  await mongoose.connect(env.mongoUri);

  const seller = await User.findOne({ role: { $in: ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN", "FARMER"] } }).lean();
  if (!seller) {
    throw new Error("No seller user found in DB. Run `npm run seed:demo` first or create an admin user.");
  }

  let inserted = 0;
  let updated = 0;

  for (const item of raw) {
    const res = await Product.findOneAndUpdate(
      { name: item.name },
      {
        $set: {
          ...item,
          sellerId: seller._id,
          seller: seller._id,
          priceCents: Math.round(Number(item.price) * 100),
          categories: item.categories || [item.category],
          isActive: true,
        },
      },
      { upsert: true, new: true, rawResult: true }
    );
    if (res?.lastErrorObject?.updatedExisting) updated += 1;
    else inserted += 1;
  }

  console.log(`✅ Marketplace products import complete: ${inserted} inserted, ${updated} updated (total in dataset: ${raw.length}).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Failed to import marketplace products:", err);
  process.exit(1);
});
