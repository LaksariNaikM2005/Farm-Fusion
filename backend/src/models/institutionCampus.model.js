import mongoose from "mongoose";

const institutionCampusSchema = new mongoose.Schema(
  {
    campus_id: { type: String, required: true, unique: true, trim: true },
    institution_id: { type: String, required: true, trim: true, index: true },
    institutionRef: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", index: true },
    campus_name: { type: String, required: true, trim: true },
    campus_type: { type: String, default: "MAIN_CAMPUS", trim: true }, // MAIN_CAMPUS, REGIONAL_CAMPUS, CONSTITUENT_COLLEGE, RESEARCH_STATION, KVK_CENTRE
    state: { type: String, default: "", trim: true, index: true },
    district: { type: String, default: "", trim: true, index: true },
    city: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    pincode: { type: String, default: "", trim: true },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number] },
    },
    official_website: { type: String, default: "", trim: true },
    official_email: { type: String, default: "", trim: true },
    official_phone: { type: String, default: "", trim: true },
    source_name: { type: String, default: "", trim: true },
    source_url: { type: String, default: "", trim: true },
    verification_date: { type: String, default: "", trim: true },
    active_status: { type: String, default: "ACTIVE", trim: true },
  },
  { timestamps: true }
);

institutionCampusSchema.index({ location: "2dsphere" }, { sparse: true });

export const InstitutionCampus = mongoose.model("InstitutionCampus", institutionCampusSchema);
export default InstitutionCampus;
