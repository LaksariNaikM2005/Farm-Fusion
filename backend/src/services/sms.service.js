import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "../config/env.js";
import CropCycle from "../models/cropCycle.model.js";
import User from "../models/user.model.js";
import Notification from "../models/notification.model.js";
import { getSocketIO } from "../socket.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SMS_LOG_PATH = path.resolve(__dirname, "../../../data/logs/sms_dispatch.jsonl");

export function normalizeIndianPhone(rawPhone) {
  if (!rawPhone) return "";
  const digits = String(rawPhone).replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (String(rawPhone).trim().startsWith("+") && digits.length >= 10) return `+${digits}`;
  return digits.length >= 10 ? `+${digits}` : "";
}

export function getActiveSmsProvider() {
  if (env.twilioAccountSid && env.twilioAuthToken && env.twilioFromNumber) return "TWILIO";
  if (env.msg91AuthKey && env.msg91TemplateId) return "MSG91";
  return "PREVIEW_LOG";
}

function appendSmsLog(entry) {
  try {
    fs.mkdirSync(path.dirname(SMS_LOG_PATH), { recursive: true });
    fs.appendFileSync(SMS_LOG_PATH, JSON.stringify(entry) + "\n", "utf-8");
  } catch {
    // non-fatal
  }
}

/**
 * Send SMS via configured provider (Twilio or MSG91).
 * When no provider credentials are configured, records honestly as LOGGED_NO_PROVIDER
 * so the UI never fakes live telecom delivery.
 */
export async function sendFarmerSms({ to, message, meta = {} }) {
  const normalizedTo = normalizeIndianPhone(to);
  const body = String(message || "").trim();
  const timestamp = new Date().toISOString();

  if (!normalizedTo) {
    const entry = {
      timestamp,
      status: "FAILED",
      provider: getActiveSmsProvider(),
      to: String(to || ""),
      message: body,
      error: "Missing or invalid phone number",
      meta,
    };
    appendSmsLog(entry);
    return entry;
  }

  // 1. Twilio SMS API
  if (env.twilioAccountSid && env.twilioAuthToken && env.twilioFromNumber) {
    try {
      const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString("base64");
      const params = new URLSearchParams({
        To: normalizedTo,
        From: env.twilioFromNumber,
        Body: body,
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params.toString(),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const entry = {
          timestamp,
          status: "FAILED",
          provider: "TWILIO",
          to: normalizedTo,
          message: body,
          error: data.message || `Twilio HTTP ${res.status}`,
          meta,
        };
        appendSmsLog(entry);
        return entry;
      }
      const entry = {
        timestamp,
        status: "SENT",
        provider: "TWILIO",
        providerMessageId: data.sid || "",
        to: normalizedTo,
        message: body,
        meta,
      };
      appendSmsLog(entry);
      return entry;
    } catch (err) {
      const entry = {
        timestamp,
        status: "FAILED",
        provider: "TWILIO",
        to: normalizedTo,
        message: body,
        error: err.message,
        meta,
      };
      appendSmsLog(entry);
      return entry;
    }
  }

  // 2. MSG91 India SMS API
  if (env.msg91AuthKey && env.msg91TemplateId) {
    try {
      const msisdn = normalizedTo.replace(/\D/g, "");
      const res = await fetch("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: {
          authkey: env.msg91AuthKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          template_id: env.msg91TemplateId,
          sender: env.msg91SenderId || "FRMFZN",
          short_url: "0",
          recipients: [{ mobiles: msisdn, message: body }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const entry = {
          timestamp,
          status: "FAILED",
          provider: "MSG91",
          to: normalizedTo,
          message: body,
          error: data.message || `MSG91 HTTP ${res.status}`,
          meta,
        };
        appendSmsLog(entry);
        return entry;
      }
      const entry = {
        timestamp,
        status: "SENT",
        provider: "MSG91",
        providerMessageId: data.request_id || "",
        to: normalizedTo,
        message: body,
        meta,
      };
      appendSmsLog(entry);
      return entry;
    } catch (err) {
      const entry = {
        timestamp,
        status: "FAILED",
        provider: "MSG91",
        to: normalizedTo,
        message: body,
        error: err.message,
        meta,
      };
      appendSmsLog(entry);
      return entry;
    }
  }

  // 3. Honest Preview Log Mode (no SMS gateway keys configured yet)
  const entry = {
    timestamp,
    status: "LOGGED_NO_PROVIDER",
    provider: "PREVIEW_LOG",
    to: normalizedTo,
    message: body,
    note: "Configure TWILIO_* or MSG91_* credentials in backend/.env to deliver live telecom SMS.",
    meta,
  };
  appendSmsLog(entry);
  return entry;
}

const CROP_DURATION_DAYS = {
  tomato: 110,
  potato: 100,
  onion: 120,
  chilli: 150,
  rice: 125,
  paddy: 125,
  wheat: 120,
  maize: 105,
  ragi: 110,
  cotton: 165,
  soybean: 100,
  groundnut: 115,
  tur: 160,
  chickpea: 105,
  mustard: 110,
  sugarcane: 300,
  cabbage: 75,
  cauliflower: 85,
  brinjal: 130,
};

export function generateDefaultStageReminders(cropName, startDateInput) {
  const start = startDateInput ? new Date(startDateInput) : new Date();
  const baseMs = Number.isNaN(start.getTime()) ? Date.now() : start.getTime();
  const cropKey = Object.keys(CROP_DURATION_DAYS).find((k) => String(cropName || "").toLowerCase().includes(k));
  const duration = cropKey ? CROP_DURATION_DAYS[cropKey] : 120;
  const day = 86400000;

  const milestones = [
    { stage: "PLAN", offset: 0, msg: `Farm Fusion: Time to finalize seed variety, soil NPK check, and budget for your ${cropName} crop.` },
    { stage: "PREPARE", offset: 3, msg: `Farm Fusion: Begin land preparation, deep ploughing, and basal FYM/manure application for ${cropName}.` },
    { stage: "PLANT", offset: 10, msg: `Farm Fusion: Sowing/transplanting window open for ${cropName}. Complete seed treatment and drip setup.` },
    { stage: "GROW", offset: Math.round(duration * 0.28), msg: `Farm Fusion: Vegetative growth stage for ${cropName}. Schedule top-dressing/fertigation and moisture check.` },
    { stage: "MONITOR", offset: Math.round(duration * 0.50), msg: `Farm Fusion: Mid-season scouting alert for ${cropName}. Check lower leaves for pests/blight and scan via AI Diagnosis.` },
    { stage: "HARVEST", offset: duration, msg: `Farm Fusion: Expected harvest window reached for ${cropName}! Plan labor, grading, and moisture checks.` },
    { stage: "SELL", offset: duration + 3, msg: `Farm Fusion: Check live APMC mandi prices on Farm Fusion before dispatching your ${cropName} harvest.` },
    { stage: "ANALYZE", offset: duration + 7, msg: `Farm Fusion: Record final harvest revenue & review your ${cropName} ROI analytics in Farm Fusion.` },
  ];

  return milestones.map((m) => ({
    stage: m.stage,
    scheduledFor: new Date(baseMs + m.offset * day),
    message: m.msg,
    status: "PENDING",
    provider: getActiveSmsProvider(),
  }));
}

/**
 * Scan all active crop cycles for due PENDING SMS reminders (scheduledFor <= now)
 * and send SMS + in-app notification + Socket.IO push.
 */
export async function processDueLifecycleSmsReminders() {
  const now = new Date();
  const cycles = await CropCycle.find({
    status: "ACTIVE",
    smsEnabled: { $ne: false },
    smsReminders: { $elemMatch: { status: "PENDING", scheduledFor: { $lte: now } } },
  });

  if (!cycles.length) return { checked: 0, processed: 0, results: [] };

  const results = [];
  const io = getSocketIO();

  for (const cycle of cycles) {
    const farmer = await User.findById(cycle.farmerId).select("fullName phone").lean();
    const targetPhone = cycle.smsPhone || farmer?.phone || "";
    let modified = false;

    for (const rem of cycle.smsReminders) {
      if (rem.status !== "PENDING" || new Date(rem.scheduledFor) > now) continue;

      const dispatch = await sendFarmerSms({
        to: targetPhone,
        message: rem.message,
        meta: {
          cropCycleId: String(cycle._id),
          cropName: cycle.cropName,
          stage: rem.stage,
          reminderId: String(rem._id),
        },
      });

      rem.status = dispatch.status;
      rem.sentAt = new Date();
      rem.provider = dispatch.provider;
      rem.providerMessageId = dispatch.providerMessageId || "";
      rem.error = dispatch.error || "";
      modified = true;

      // Also persist in-app notification so farmer always sees the alert
      try {
        const notif = await Notification.create({
          userId: cycle.farmerId,
          type: "MONITORING_ALERT",
          title: `📲 Lifecycle Reminder: ${cycle.cropName} (${rem.stage})`,
          message: rem.message,
          linkUrl: "/farmer/lifecycle",
          metadata: { cropCycleId: cycle._id, stage: rem.stage, smsStatus: dispatch.status },
        });
        if (io) {
          io.to(cycle.farmerId.toString()).emit("notification", {
            _id: notif._id,
            type: notif.type,
            title: notif.title,
            message: notif.message,
            linkUrl: notif.linkUrl,
            read: false,
            createdAt: notif.createdAt,
          });
        }
      } catch {
        // non-fatal
      }

      results.push({
        cropCycleId: cycle._id,
        reminderId: rem._id,
        stage: rem.stage,
        status: dispatch.status,
        provider: dispatch.provider,
      });
    }

    if (modified) {
      await cycle.save();
    }
  }

  return { checked: cycles.length, processed: results.length, results };
}

let smsSchedulerHandle = null;

export function startLifecycleSmsScheduler(intervalMs = 60000) {
  if (smsSchedulerHandle) return smsSchedulerHandle;
  smsSchedulerHandle = setInterval(() => {
    processDueLifecycleSmsReminders().catch((err) => {
      console.warn("Lifecycle SMS scheduler warning:", err.message);
    });
  }, intervalMs);
  console.info(`📲 Farm Lifecycle SMS Scheduler started (${Math.round(intervalMs / 1000)}s interval, provider: ${getActiveSmsProvider()})`);
  return smsSchedulerHandle;
}
