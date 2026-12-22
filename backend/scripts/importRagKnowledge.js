import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import KnowledgeDocument from "../src/models/knowledgeDocument.model.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, "../../ai-service/data/datasets/rag/farmer_rag_knowledge.json");

async function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  await mongoose.connect(env.mongoUri);

  let inserted = 0;
  let updated = 0;

  for (const doc of raw) {
    const res = await KnowledgeDocument.findOneAndUpdate(
      { title: doc.title },
      { $set: { ...doc, isActive: true, lastVerifiedDate: new Date() } },
      { upsert: true, new: true, rawResult: true }
    );
    if (res?.lastErrorObject?.updatedExisting) updated += 1;
    else inserted += 1;
  }

  console.log(`✅ RAG Knowledge Base import complete: ${inserted} inserted, ${updated} updated (total in dataset: ${raw.length}).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Failed to import RAG knowledge documents:", err);
  process.exit(1);
});
