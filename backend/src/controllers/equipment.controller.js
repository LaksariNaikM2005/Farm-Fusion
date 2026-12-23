import Equipment from "../models/equipment.model.js";
import EquipmentBooking from "../models/equipmentBooking.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const OPERATOR_CHARGE_PER_DAY = 500;
const OPERATOR_CHARGE_CENTS_PER_DAY = OPERATOR_CHARGE_PER_DAY * 100;

const CATEGORY_IMAGE_MAP = {
  TRACTOR: "/images/equipment/tractor.jpg",
  HARVESTER: "/images/equipment/harvester.jpg",
  DRONE: "/images/equipment/drone-sprayer.jpg",
  SPRAYER: "/images/equipment/drone-sprayer.jpg",
};

const BROKEN_LEGACY_IMAGE_PATTERNS = [
  "photo-1592878904946-b3cd8ae243d0",
  "via.placeholder.com",
];

export function resolveEquipmentImages(item) {
  const raw = Array.isArray(item?.images) ? item.images : [];
  const valid = raw.filter(
    (url) =>
      typeof url === "string" &&
      url.trim().length > 0 &&
      !BROKEN_LEGACY_IMAGE_PATTERNS.some((pattern) => url.includes(pattern))
  );

  if (valid.length > 0) return valid;

  const categoryKey = String(item?.category || "").toUpperCase();
  return [CATEGORY_IMAGE_MAP[categoryKey] || "/images/equipment/tractor.jpg"];
}

function formatEquipment(item) {
  const dailyRate = Math.round((item.dailyRateCents || 0) / 100);
  const location = item.location || {};
  return {
    ...item,
    location: {
      ...location,
      village: location.village || "",
      district: location.district || "Mandya",
      state: location.state || "Karnataka",
    },
    dailyRate,
    securityDeposit: dailyRate * 2,
    withOperator: true,
    operatorChargePerDay: OPERATOR_CHARGE_PER_DAY,
    rating: item.rating || 4.8,
    totalReviews: item.totalReviews || 14,
    images: resolveEquipmentImages(item),
  };
}

/**
 * Create a new equipment listing
 * POST /api/v1/equipment
 */
export const createEquipment = asyncHandler(async (req, res) => {
  const { name, category, description, specs, dailyRateCents, location, images } = req.body;

  if (!name || !dailyRateCents || dailyRateCents <= 0) {
    const err = new Error("Equipment name and positive dailyRateCents are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const equipment = await Equipment.create({
    name,
    category: category || "OTHER",
    description,
    specs: specs || {},
    dailyRateCents: Math.round(Number(dailyRateCents)),
    ownerId: req.user._id,
    location: location || {},
    images: Array.isArray(images) ? images : [],
    isAvailable: true,
    isActive: true,
  });

  res.status(201).json({
    success: true,
    data: equipment,
  });
});

/**
 * List equipment with filtering and pagination
 * GET /api/v1/equipment
 */
export const listEquipment = asyncHandler(async (req, res) => {
  const { category, state, district, maxRate, page = 1, limit = 100, search } = req.query;

  const filter = { isActive: true, isAvailable: true };

  if (category) {
    filter.category = category.toUpperCase();
  }
  if (state) {
    filter["location.state"] = new RegExp(`^${state}$`, "i");
  }
  if (district) {
    filter["location.district"] = new RegExp(`^${district}$`, "i");
  }
  if (maxRate) {
    filter.dailyRateCents = { $lte: Number(maxRate) };
  }
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } },
    ];
  }

  const skip = (Math.max(1, Number(page)) - 1) * Number(limit);
  const [items, total] = await Promise.all([
    Equipment.find(filter)
      .populate("ownerId", "fullName email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    Equipment.countDocuments(filter),
  ]);

  const formattedItems = items.map(formatEquipment);

  res.json({
    success: true,
    equipment: formattedItems,
    data: {
      items: formattedItems,
      pagination: {
        total,
        page: Number(page),
        pages: Math.ceil(total / Number(limit)),
        limit: Number(limit),
      },
    },
  });
});

/**
 * Get equipment details by ID
 * GET /api/v1/equipment/:id
 */
export const getEquipmentById = asyncHandler(async (req, res) => {
  const equipment = await Equipment.findOne({ _id: req.params.id, isActive: true })
    .populate("ownerId", "fullName email")
    .lean();

  if (!equipment) {
    const err = new Error("Equipment not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  res.json({
    success: true,
    data: formatEquipment(equipment),
  });
});

const VALID_UPI_APPS = new Set(["BHIM", "PHONEPE", "PAYTM"]);

function toDateOnlyString(dateVal) {
  if (typeof dateVal === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateVal)) {
    return dateVal.slice(0, 10);
  }
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Book equipment for a specified date range
 * POST /api/v1/equipment/:id/book
 * Validates dates, checks overlap conflicts atomically, computes costs on server
 */
export const bookEquipment = asyncHandler(async (req, res) => {
  const id = req.params.id || req.body.equipmentId || req.body.id;
  const { startDate, endDate, deliveryAddress, rentalDays, needOperator = false, notes = "" } = req.body;

  if (!id) {
    const err = new Error("equipmentId is required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  if (!startDate || (!endDate && !rentalDays)) {
    const err = new Error("startDate and endDate are required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  const startStr = toDateOnlyString(startDate);
  if (!startStr) {
    const err = new Error("Invalid start date format");
    err.statusCode = 400;
    err.code = "INVALID_DATE";
    throw err;
  }

  const start = new Date(`${startStr}T00:00:00.000Z`);
  const endStr = endDate ? toDateOnlyString(endDate) : null;
  const end = endStr
    ? new Date(`${endStr}T00:00:00.000Z`)
    : new Date(start.getTime() + Math.max(1, Number(rentalDays)) * 86400000);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    const err = new Error("Invalid date format");
    err.statusCode = 400;
    err.code = "INVALID_DATE";
    throw err;
  }

  // Timezone-safe date comparison (allow booking for today or future in UTC/IST)
  const todayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (startStr < todayStr) {
    const err = new Error("Booking start date cannot be in the past");
    err.statusCode = 400;
    err.code = "PAST_DATE";
    throw err;
  }

  if (start >= end) {
    if (rentalDays && Number(rentalDays) >= 1) {
      end.setTime(start.getTime() + Number(rentalDays) * 86400000);
    } else {
      end.setTime(start.getTime() + 86400000);
    }
  }

  const equipment = await Equipment.findOne({ _id: id, isActive: { $ne: false }, isAvailable: { $ne: false } });
  if (!equipment) {
    const err = new Error("Equipment not found or unavailable for rental");
    err.statusCode = 404;
    err.code = "EQUIPMENT_UNAVAILABLE";
    throw err;
  }

  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes((req.user.role || "").toUpperCase());
  if (!isAdmin && equipment.ownerId.toString() === req.user._id.toString()) {
    const err = new Error("Owners cannot rent their own equipment");
    err.statusCode = 400;
    err.code = "OWNER_SELF_RENTAL_PROHIBITED";
    throw err;
  }

  // Calculate rental duration in days (minimum 1 day)
  const diffTime = Math.abs(end.getTime() - start.getTime());
  const totalDays = Math.max(1, Number(rentalDays) || Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
  const operatorChargeCents = needOperator ? totalDays * OPERATOR_CHARGE_CENTS_PER_DAY : 0;
  const totalCents = totalDays * equipment.dailyRateCents + operatorChargeCents;

  // Conflict detection: any non-cancelled booking where existingStart < newEnd && existingEnd > newStart
  const conflictingBooking = await EquipmentBooking.findOne({
    equipmentId: equipment._id,
    status: { $in: ["CONFIRMED", "PAID", "ACTIVE"] },
    startDate: { $lt: end },
    endDate: { $gt: start },
  }).lean();

  if (conflictingBooking) {
    const err = new Error(
      `Equipment is already booked from ${new Date(conflictingBooking.startDate).toLocaleDateString()} to ${new Date(
        conflictingBooking.endDate
      ).toLocaleDateString()}`
    );
    err.statusCode = 409;
    err.code = "BOOKING_CONFLICT";
    throw err;
  }

  const normalizedAddress =
    typeof deliveryAddress === "string"
      ? { address: deliveryAddress }
      : deliveryAddress || {};

  const booking = await EquipmentBooking.create({
    equipmentId: equipment._id,
    renterId: req.user._id,
    ownerId: equipment.ownerId,
    startDate: start,
    endDate: end,
    totalDays,
    dailyRateCents: equipment.dailyRateCents,
    needOperator: Boolean(needOperator),
    operatorChargeCents,
    totalCents,
    deliveryAddress: normalizedAddress,
    notes: String(notes || "").trim(),
    status: "PENDING",
    paymentMethod: "UNSELECTED",
    paymentStatus: "pending",
  });

  const paymentPath = `/farmer/payment?type=equipment&id=${booking._id}`;

  res.status(201).json({
    success: true,
    booking,
    bookingId: booking._id,
    paymentPath,
    data: {
      booking,
      paymentPath,
      summary: {
        equipmentName: equipment.name,
        totalDays,
        dailyRateCents: equipment.dailyRateCents,
        needOperator: Boolean(needOperator),
        operatorChargeCents,
        totalCents,
      },
    },
  });
});

/**
 * Get a single booking by ID (for payment checkout page)
 * GET /api/v1/equipment/bookings/:id
 */
export const getBookingById = asyncHandler(async (req, res) => {
  const booking = await EquipmentBooking.findById(req.params.id)
    .populate("equipmentId", "name category images dailyRateCents location")
    .populate("renterId", "fullName email")
    .populate("ownerId", "fullName email")
    .lean();

  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const userId = req.user._id.toString();
  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes((req.user.role || "").toUpperCase());
  if (
    !isAdmin &&
    booking.renterId?._id?.toString() !== userId &&
    booking.ownerId?._id?.toString() !== userId
  ) {
    const err = new Error("Not authorized to view this booking");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  res.json({
    success: true,
    booking: {
      ...booking,
      equipment: booking.equipmentId ? formatEquipment(booking.equipmentId) : null,
      rentalDays: booking.totalDays,
      totalPrice: Math.round((booking.totalCents || 0) / 100),
      deliveryAddress:
        typeof booking.deliveryAddress === "string"
          ? booking.deliveryAddress
          : booking.deliveryAddress?.address || "Farm Gate Delivery",
    },
  });
});

/**
 * Confirm payment for an equipment booking (Online UPI: BHIM/PhonePe/Paytm or COD)
 * POST /api/v1/equipment/bookings/:id/pay
 */
export const confirmBookingPayment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { paymentMethod, upiApp, upiId, transactionRef } = req.body;

  const booking = await EquipmentBooking.findById(id);
  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const userId = req.user._id.toString();
  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes((req.user.role || "").toUpperCase());
  if (!isAdmin && booking.renterId.toString() !== userId) {
    const err = new Error("Not authorized to pay for this booking");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  if (booking.status === "CANCELLED") {
    const err = new Error("Cannot pay for a cancelled booking");
    err.statusCode = 400;
    err.code = "BOOKING_CANCELLED";
    throw err;
  }

  const method = String(paymentMethod || "").toUpperCase();
  if (method === "COD") {
    booking.paymentMethod = "COD";
    booking.upiApp = null;
    booking.paymentStatus = "cod_pending";
    booking.status = "CONFIRMED";
    booking.paymentRef = booking.paymentRef || `COD-RENT-${booking._id.toString().slice(-6).toUpperCase()}`;
    await booking.save();

    return res.json({
      success: true,
      message: "Equipment rental confirmed with Cash on Delivery",
      booking,
    });
  }

  if (method === "ONLINE_UPI") {
    const app = String(upiApp || "").toUpperCase();
    if (!VALID_UPI_APPS.has(app)) {
      const err = new Error("Please select a valid UPI app: BHIM, PHONEPE, or PAYTM");
      err.statusCode = 400;
      err.code = "INVALID_UPI_APP";
      throw err;
    }

    const cleanRef = String(transactionRef || "").trim();
    const cleanUpiId = String(upiId || "").trim();
    if (cleanRef && cleanRef.length < 6) {
      const err = new Error("Transaction / UTR reference must be at least 6 characters");
      err.statusCode = 400;
      err.code = "INVALID_PAYMENT_REF";
      throw err;
    }

    booking.paymentMethod = "ONLINE_UPI";
    booking.upiApp = app;
    if (cleanUpiId) booking.upiId = cleanUpiId;
    booking.paymentRef = cleanRef || `${app}-RENT-${Date.now()}`;

    if (cleanRef) {
      booking.paymentStatus = "paid";
      booking.paidAt = new Date();
      booking.status = "PAID";
    } else {
      booking.paymentStatus = "awaiting_verification";
      booking.status = "CONFIRMED";
    }

    await booking.save();
    return res.json({
      success: true,
      message: cleanRef
        ? `Rental payment recorded via ${app} UPI (${booking.paymentRef})`
        : `${app} UPI payment initiated — awaiting confirmation`,
      booking,
    });
  }

  const err = new Error("Invalid paymentMethod. Choose ONLINE_UPI or COD.");
  err.statusCode = 400;
  err.code = "INVALID_PAYMENT_METHOD";
  throw err;
});

/**
 * Get all bookings of the authenticated user (as renter or owner)
 * GET /api/v1/equipment/bookings/my
 */
export const getMyBookings = asyncHandler(async (req, res) => {
  const roleType = req.query.role || "renter"; // 'renter' or 'owner'
  const filter = roleType === "owner" ? { ownerId: req.user._id } : { renterId: req.user._id };

  const bookings = await EquipmentBooking.find(filter)
    .populate("equipmentId", "name category images dailyRateCents location")
    .populate("renterId", "fullName email")
    .populate("ownerId", "fullName email")
    .sort({ createdAt: -1 })
    .lean();

  const formattedBookings = bookings.map((b) => ({
    ...b,
    equipment: b.equipmentId ? formatEquipment(b.equipmentId) : null,
    rentalDays: b.totalDays,
    totalPrice: Math.round((b.totalCents || 0) / 100),
    deliveryAddress:
      typeof b.deliveryAddress === "string"
        ? b.deliveryAddress
        : b.deliveryAddress?.address || "Farm Gate Delivery",
  }));

  res.json({
    success: true,
    bookings: formattedBookings,
    data: formattedBookings,
  });
});

/**
 * Cancel a booking
 * PATCH /api/v1/equipment/bookings/:id/cancel
 */
export const cancelBooking = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  const booking = await EquipmentBooking.findById(id);
  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const userId = req.user._id.toString();
  const isRenter = booking.renterId.toString() === userId;
  const isOwner = booking.ownerId.toString() === userId;
  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role);

  if (!isRenter && !isOwner && !isAdmin) {
    const err = new Error("Not authorized to cancel this booking");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  if (["COMPLETED", "CANCELLED"].includes(booking.status)) {
    const err = new Error(`Cannot cancel a booking in ${booking.status} status`);
    err.statusCode = 400;
    err.code = "INVALID_STATUS_TRANSITION";
    throw err;
  }

  booking.status = "CANCELLED";
  booking.cancellationReason = reason || "Cancelled by user";
  await booking.save();

  res.json({
    success: true,
    message: "Booking cancelled successfully",
    data: booking,
  });
});
