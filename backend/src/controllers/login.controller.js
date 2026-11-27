import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { normalizePhone } from "../utils/phone.js";
import { env } from "../config/env.js";

export const login = asyncHandler(async (req, res) => {
  const { identifier, email, phone, password } = req.body;
  const rawLogin = (identifier || email || phone || "").trim();

  if (!rawLogin || !password) {
    const err = new Error("Email or phone number and password are required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  let user = null;
  if (rawLogin.includes("@")) {
    user = await User.findOne({ email: rawLogin.toLowerCase() }).select("+passwordHash").lean();
  } else {
    const normalizedPhone = normalizePhone(rawLogin);
    const digitsOnly = normalizedPhone.replace(/^\+/, "");
    user = await User.findOne({
      $or: [
        { phone: normalizedPhone },
        { phone: digitsOnly },
        { phone: `+${digitsOnly}` },
      ],
    })
      .select("+passwordHash")
      .lean();
  }

  if (!user || !user.isActive || user.accountStatus === "SUSPENDED" || user.accountStatus === "REJECTED") {
    const err = new Error("Invalid credentials or account suspended");
    err.statusCode = 401;
    err.code = "UNAUTHENTICATED";
    throw err;
  }

  const match = await bcrypt.compare(password, user.passwordHash);

  if (!match) {
    const err = new Error("Invalid credentials");
    err.statusCode = 401;
    err.code = "UNAUTHENTICATED";
    throw err;
  }

  const token = jwt.sign({ sub: user._id, role: user.role }, env.jwtSecret, {
    expiresIn: "7d",
  });

  const safeUser = {
    _id: user._id,
    id: user._id,
    name: user.fullName,
    fullName: user.fullName,
    email: user.email || "",
    phone: user.phone || "",
    role: user.role,
    organizationId: user.organizationId,
    institutionId: user.institutionId || null,
    institutionCode: user.institutionCode || "",
    institutionName: user.institutionName || "",
    institutionVerificationStatus: user.institutionVerificationStatus || "UNVERIFIED",
    accountStatus: user.accountStatus || "ACTIVE",
    emailVerified: Boolean(user.emailVerified),
    expertVerificationStatus: user.expertVerificationStatus || "NOT_REQUIRED",
    isVerified: Boolean(user.isVerified),
  };

  res.json({
    success: true,
    token,
    user: safeUser,
    data: {
      token,
      user: safeUser,
    },
  });
});
