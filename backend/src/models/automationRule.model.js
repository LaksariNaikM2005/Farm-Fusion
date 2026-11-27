import mongoose from "mongoose";

const executionLogSchema = new mongoose.Schema(
  {
    triggeredAt: { type: Date, default: Date.now },
    observedValue: { type: String },
    thresholdValue: { type: String },
    actionTaken: { type: String, required: true },
    status: {
      type: String,
      enum: ["EXECUTED", "SKIPPED", "FAILED"],
      default: "EXECUTED",
    },
    details: { type: String },
  },
  { _id: false }
);

const automationRuleSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    category: {
      type: String,
      enum: ["IRRIGATION", "DISEASE_ALERT", "MARKET_PRICE", "WEATHER_ALERT", "SOIL_HEALTH", "LIVESTOCK"],
      required: true,
    },
    isEnabled: { type: Boolean, default: true },
    trigger: {
      metric: {
        type: String,
        enum: [
          "TEMPERATURE_C",
          "HUMIDITY_PCT",
          "PRECIPITATION_MM",
          "WIND_SPEED_KMH",
          "BLIGHT_RISK_SCORE",
          "DISEASE_DETECTED",
          "MARKET_PRICE_INR",
          "SOIL_MOISTURE_PCT",
          "SOIL_PH_DEVIATION",
        ],
        required: true,
      },
      operator: {
        type: String,
        enum: ["GT", "GTE", "LT", "LTE", "EQ"],
        default: "GT",
      },
      threshold: { type: Number, required: true },
      targetEntity: { type: String, default: "Tomato" },
      unit: { type: String, default: "" },
    },
    action: {
      type: {
        type: String,
        enum: ["SEND_ALERT", "SCHEDULE_IRRIGATION", "SCHEDULE_SPRAY", "LOG_ACTIVITY", "ESCALATE_EXPERT"],
        default: "SEND_ALERT",
      },
      messageTemplate: { type: String, default: "" },
    },
    cooldownMinutes: { type: Number, default: 30, min: 1 },
    lastTriggeredAt: { type: Date },
    triggerCount: { type: Number, default: 0 },
    executionLogs: [executionLogSchema],
  },
  { timestamps: true }
);

automationRuleSchema.index({ farmerId: 1, isEnabled: 1 });

export default mongoose.model("AutomationRule", automationRuleSchema);
