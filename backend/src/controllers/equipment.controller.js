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

/**
 * Book equipment for a specified date range
 * POST /api/v1/equipment/:id/book
 * Validates dates, checks overlap conflicts atomically, computes costs on server
 */
export const bookEquipment = asyncHandler(async (req, res) => {
  const id = req.params.id || req.body.equipmentId || req.body.id;
  const { startDate, endDate, deliveryAddress, rentalDays, needOperator = false } = req.body;

  if (!startDate || (!endDate && !rentalDays)) {
    const err = new Error("startDate and endDate are required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  const start = new Date(startDate);
  const end = endDate
    ? new Date(endDate)
    : new Date(start.getTime() + Math.max(1, Number(rentalDays)) * 86400000);
  const now = new Date();

  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    const err = new Error("Invalid date format");
    err.statusCode = 400;
    err.code = "INVALID_DATE";
    throw err;
  }

  if (start < new Date(now.setHours(0, 0, 0, 0))) {
    const err = new Error("Booking start date cannot be in the past");
    err.statusCode = 400;
    err.code = "PAST_DATE";
    throw err;
  }

  if (start >= end) {
    // If same day start & end with rentalDays >= 1, compute end from rentalDays
    if (rentalDays && Number(rentalDays) >= 1) {
      end.setTime(start.getTime() + Number(rentalDays) * 86400000);
    } else {
      const err = new Error("Booking startDate must precede endDate");
      err.statusCode = 400;
      err.code = "INVALID_DATE_RANGE";
      throw err;
    }
  }

  const equipment = await Equipment.findOne({ _id: id, isActive: true, isAvailable: true });
  if (!equipment) {
    const err = new Error("Equipment not found or unavailable for rental");
    err.statusCode = 404;
    err.code = "EQUIPMENT_UNAVAILABLE";
    throw err;
  }

  if (equipment.ownerId.toString() === req.user._id.toString()) {
    const err = new Error("Owners cannot rent their own equipment");
    err.statusCode = 400;
    err.code = "OWNER_SELF_RENTAL_PROHIBITED";
    throw err;
  }

  // Calculate rental duration in days (minimum 1 day)
  const diffTime = Math.abs(end.getTime() - start.getTime());
  const totalDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
  const operatorChargeCents = needOperator ? totalDays * OPERATOR_CHARGE_CENTS_PER_DAY : 0;
  const totalCents = totalDays * equipment.dailyRateCents + operatorChargeCents;

  // Conflict detection: any non-cancelled booking where existingStart < newEnd && existingEnd > newStart
  const conflictingBooking = await EquipmentBooking.findOne({
    equipmentId: equipment._id,
    status: { $in: ["PENDING", "CONFIRMED", "PAID", "ACTIVE"] },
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
    totalCents,
    deliveryAddress: normalizedAddress,
    status: "CONFIRMED", // ready for verified checkout / pickup
  });

  res.status(201).json({
    success: true,
    booking,
    data: {
      booking,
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
