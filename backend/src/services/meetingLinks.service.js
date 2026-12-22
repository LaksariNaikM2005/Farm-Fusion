import { env } from "../config/env.js";
import { normalizeIndianPhone } from "./sms.service.js";

const GOOGLE_MEET_REGEX = /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3}|new|lookup\/[a-zA-Z0-9_-]+)(\?.*)?$/i;

export function isValidGoogleMeetUrl(url) {
  if (!url) return false;
  return GOOGLE_MEET_REGEX.test(String(url).trim());
}

function toGoogleCalDate(dateObj) {
  return dateObj.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/**
 * Generates Google Calendar invite URL (with 1-click Google Meet creation inside Calendar)
 */
export function buildGoogleCalendarUrl({
  title,
  description,
  scheduledAt,
  durationMinutes = 30,
  googleMeetUrl = "",
  attendeeEmails = [],
}) {
  const start = new Date(scheduledAt);
  const safeStart = Number.isNaN(start.getTime()) ? new Date(Date.now() + 3600000) : start;
  const end = new Date(safeStart.getTime() + Math.max(15, Number(durationMinutes) || 30) * 60 * 1000);

  const detailsParts = [
    description || "Farm Fusion Agricultural Expert Consultation.",
    googleMeetUrl ? `Google Meet Link: ${googleMeetUrl}` : "Click 'Add Google Meet video conferencing' in Google Calendar to generate the Meet link.",
  ];

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Farm Fusion: ${title || "Expert Consultation"}`,
    dates: `${toGoogleCalDate(safeStart)}/${toGoogleCalDate(end)}`,
    details: detailsParts.join("\n\n"),
    location: googleMeetUrl || "Google Meet (Online)",
  });

  for (const email of attendeeEmails) {
    if (email && String(email).includes("@") && !email.endsWith(".local")) {
      params.append("add", email);
    }
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Generates pre-filled WhatsApp Click-to-Chat URL (wa.me)
 */
export function buildWhatsAppInviteUrl({
  phone,
  title,
  scheduledAt,
  durationMinutes = 30,
  farmerName = "Farmer",
  expertName = "Agricultural Expert",
  googleMeetUrl = "",
  googleCalendarUrl = "",
  roomUrl = "",
  bookingRef = "",
}) {
  const when = new Date(scheduledAt);
  const whenText = Number.isNaN(when.getTime())
    ? "Scheduled Time"
    : when.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  const lines = [
    `🌾 *Farm Fusion Consultation Scheduled*`,
    bookingRef ? `Ref: #${bookingRef}` : null,
    `Topic: ${title || "Crop Advisory"}`,
    `Farmer: ${farmerName}`,
    `Expert: ${expertName}`,
    `Time: ${whenText} (${durationMinutes} mins)`,
    googleMeetUrl ? `Google Meet: ${googleMeetUrl}` : null,
    !googleMeetUrl && roomUrl ? `Video Room: ${roomUrl}` : null,
    googleCalendarUrl ? `Add to Calendar: ${googleCalendarUrl}` : null,
  ].filter(Boolean);

  const text = encodeURIComponent(lines.join("\n"));
  const normalized = normalizeIndianPhone(phone).replace(/\D/g, "");
  return normalized ? `https://wa.me/${normalized}?text=${text}` : `https://wa.me/?text=${text}`;
}

/**
 * Optional Meta WhatsApp Business Cloud API sender.
 * When credentials are absent, cleanly returns CLICK_TO_CHAT mode with pre-filled wa.me link.
 */
export async function sendWhatsAppMessage({ to, text, fallbackUrl }) {
  const normalized = normalizeIndianPhone(to).replace(/\D/g, "");
  if (!env.whatsappAccessToken || !env.whatsappPhoneNumberId || !normalized) {
    return {
      mode: "CLICK_TO_CHAT",
      sent: false,
      whatsappUrl: fallbackUrl,
      note: "Meta WhatsApp Cloud API not configured — open the pre-filled WhatsApp link to send directly.",
    };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v20.0/${env.whatsappPhoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.whatsappAccessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: normalized,
          type: "text",
          text: { body: String(text || "").slice(0, 4000) },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        mode: "CLICK_TO_CHAT",
        sent: false,
        whatsappUrl: fallbackUrl,
        error: data?.error?.message || `WhatsApp API HTTP ${res.status}`,
      };
    }
    return {
      mode: "CLOUD_API",
      sent: true,
      messageId: data?.messages?.[0]?.id || "",
      whatsappUrl: fallbackUrl,
    };
  } catch (err) {
    return {
      mode: "CLICK_TO_CHAT",
      sent: false,
      whatsappUrl: fallbackUrl,
      error: err.message,
    };
  }
}

export function buildMeetingBundle({
  appointment,
  farmer,
  expert,
  overridePhone = "",
}) {
  const baseMeet = appointment.googleMeetUrl || env.defaultMeetUrl || "";
  const googleCalendarUrl = buildGoogleCalendarUrl({
    title: appointment.title || appointment.topic,
    description: appointment.description,
    scheduledAt: appointment.scheduledAt,
    durationMinutes: appointment.durationMinutes || 30,
    googleMeetUrl: baseMeet,
    attendeeEmails: [farmer?.email, expert?.email],
  });

  const targetPhone = overridePhone || appointment.whatsappPhone || farmer?.phone || expert?.phone || "";
  const roomUrl = `${env.frontendUrl}/farmer/video/${appointment._id}?room=${appointment.meetingRoomId}`;
  const whatsappUrl = buildWhatsAppInviteUrl({
    phone: targetPhone,
    title: appointment.title || appointment.topic,
    scheduledAt: appointment.scheduledAt,
    durationMinutes: appointment.durationMinutes || 30,
    farmerName: farmer?.fullName || farmer?.name || "Farmer",
    expertName: expert?.fullName || expert?.name || "Agricultural Expert",
    googleMeetUrl: baseMeet,
    googleCalendarUrl,
    roomUrl,
    bookingRef: String(appointment._id).slice(-8).toUpperCase(),
  });

  return {
    googleMeetUrl: baseMeet,
    googleMeetCreateUrl: "https://meet.google.com/new",
    googleCalendarUrl,
    whatsappUrl,
    roomUrl,
  };
}
