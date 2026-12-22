// Attempt to load .env using Node's native loader if available, or dotenv
try {
  if (typeof process.loadEnvFile === "function") {
    process.loadEnvFile();
  } else {
    const dotenv = await import("dotenv");
    dotenv.default?.config();
  }
} catch (e) {
  // Graceful fallback if .env file is not present
}

const isProduction = process.env.NODE_ENV === "production";
const required = ["MONGODB_URI", "JWT_SECRET"];

if (isProduction) {
  required.push("AI_SERVICE_URL", "FRONTEND_URL");
}

const missing = required.filter((k) => !process.env[k]);
if (missing.length && isProduction) {
  console.error(`❌ Missing required env vars: ${missing.join(", ")}. Exiting.`);
  process.exit(1);
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  mongoUri: process.env.MONGODB_URI || "mongodb://localhost:27017/farm_fusion",
  jwtSecret: process.env.JWT_SECRET || "farm_fusion_dev_jwt_secret_change_in_prod_123456",
  aiServiceUrl: process.env.AI_SERVICE_URL || "http://localhost:8000",
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:8098",
  port: Number(process.env.PORT) || 4000,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
  openWeatherApiKey: process.env.OPENWEATHER_API_KEY || "",
  // Optional SMS / WhatsApp providers (falls back cleanly to DRY_RUN_LOGGED / Click-to-Chat)
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || "",
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || "",
  twilioFromNumber: process.env.TWILIO_FROM_NUMBER || "",
  msg91AuthKey: process.env.MSG91_AUTH_KEY || "",
  msg91SenderId: process.env.MSG91_SENDER_ID || "FRMFZN",
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID || "",
  whatsappAccessToken: process.env.WHATSAPP_ACCESS_TOKEN || "",
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
  defaultMeetUrl: process.env.DEFAULT_GOOGLE_MEET_URL || "",
};
