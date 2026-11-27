import mongoose from "mongoose";

export const INSTITUTION_CATEGORIES = [
  "AGRICULTURAL_UNIVERSITY",
  "AGRICULTURAL_RESEARCH",
  "AGRICULTURAL_EXTENSION",
  "HORTICULTURE",
  "VETERINARY_ANIMAL_SCIENCES",
  "FISHERIES_AQUACULTURE",
  "AGRICULTURAL_ENGINEERING",
  "ALLIED_INSTITUTION",
];

export const INSTITUTION_TYPES = [
  "STATE_AGRICULTURAL_UNIVERSITY",
  "CENTRAL_AGRICULTURAL_UNIVERSITY",
  "DEEMED_UNIVERSITY",
  "CENTRAL_UNIVERSITY_FACULTY",
  "PRIVATE_UNIVERSITY",
  "AGRICULTURAL_COLLEGE",
  "ICAR_INSTITUTE",
  "NATIONAL_RESEARCH_CENTRE",
  "NATIONAL_BUREAU",
  "RESEARCH_DIRECTORATE",
  "REGIONAL_RESEARCH_STATION",
  "GOVERNMENT_RESEARCH_CENTRE",
  "KRISHI_VIGYAN_KENDRA",
  "ATARI_CENTRE",
  "EXTENSION_TRAINING_CENTRE",
  "HORTICULTURAL_UNIVERSITY",
  "HORTICULTURAL_COLLEGE",
  "HORTICULTURAL_INSTITUTE",
  "VETERINARY_UNIVERSITY",
  "VETERINARY_COLLEGE",
  "ANIMAL_DAIRY_POULTRY_INSTITUTE",
  "FISHERIES_UNIVERSITY",
  "FISHERIES_COLLEGE",
  "FISHERIES_MARINE_INSTITUTE",
  "AGRICULTURAL_ENGINEERING_COLLEGE",
  "AGRICULTURAL_ENGINEERING_INSTITUTE",
  "FORESTRY_INSTITUTE",
  "SOIL_WATER_INSTITUTE",
  "FOOD_TECHNOLOGY_INSTITUTE",
  "AGRIBUSINESS_MANAGEMENT_INSTITUTE",
  "OTHER_ALLIED_INSTITUTE",
];

const institutionSchema = new mongoose.Schema(
  {
    institution_id: { type: String, required: true, unique: true, trim: true, index: true },
    institution_name: { type: String, required: true, trim: true },
    institution_name_local: { type: String, default: "", trim: true },
    abbreviation: { type: String, default: "", trim: true, uppercase: true, index: true },
    institution_type: { type: String, required: true, trim: true, index: true },
    institution_category: { type: String, required: true, trim: true, index: true },
    sub_category: { type: String, default: "", trim: true, index: true },
    ownership_type: { type: String, default: "", trim: true, index: true },
    government_affiliation: { type: String, default: "", trim: true },
    recognition_authority: { type: String, default: "", trim: true, index: true },
    recognition_status: { type: String, default: "REQUIRES_VERIFICATION", trim: true, index: true },
    recognition_reference: { type: String, default: "", trim: true },
    establishment_year: { type: Number, default: null },
    state: { type: String, default: "", trim: true, index: true },
    district: { type: String, default: "", trim: true, index: true },
    city: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    pincode: { type: String, default: "", trim: true },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    // GeoJSON Point populated ONLY when verified real coordinates exist
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number] }, // [longitude, latitude]
    },
    official_website: { type: String, default: "", trim: true },
    official_email: { type: String, default: "", trim: true, lowercase: true },
    official_phone: { type: String, default: "", trim: true },
    departments: [{ type: String, trim: true }],
    courses: [{ type: String, trim: true }],
    specializations: [{ type: String, trim: true }],
    research_areas: [{ type: String, trim: true }],
    facilities: [{ type: String, trim: true }],
    affiliated_university: { type: String, default: "", trim: true },
    parent_organization: { type: String, default: "", trim: true },
    aliases: [{ type: String, trim: true }],
    source_name: { type: String, required: true, trim: true },
    source_url: { type: String, required: true, trim: true },
    verification_date: { type: String, default: "", trim: true },
    active_status: { type: String, default: "ACTIVE", trim: true, index: true },
    data_quality_status: { type: String, default: "PARTIAL", trim: true, index: true },
    campusCount: { type: Number, default: 1 },
  },
  { timestamps: true }
);

institutionSchema.pre("save", function () {
  if (
    typeof this.latitude === "number" &&
    typeof this.longitude === "number" &&
    Number.isFinite(this.latitude) &&
    Number.isFinite(this.longitude) &&
    this.latitude >= -90 &&
    this.latitude <= 90 &&
    this.longitude >= -180 &&
    this.longitude <= 180
  ) {
    this.location = {
      type: "Point",
      coordinates: [this.longitude, this.latitude],
    };
  } else {
    this.location = undefined;
  }
});

institutionSchema.index({ state: 1, district: 1 });
institutionSchema.index({ institution_category: 1, state: 1 });
institutionSchema.index({ specializations: 1 });
institutionSchema.index({ location: "2dsphere" }, { sparse: true });
institutionSchema.index(
  {
    institution_name: "text",
    abbreviation: "text",
    aliases: "text",
    city: "text",
    district: "text",
    state: "text",
    specializations: "text",
    research_areas: "text",
  },
  {
    weights: {
      institution_name: 10,
      abbreviation: 8,
      aliases: 6,
      specializations: 4,
      district: 3,
      state: 2,
    },
  }
);

export const Institution = mongoose.model("Institution", institutionSchema);
export default Institution;
