import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import User from "../src/models/user.model.js";

async function resetAndCreateUsers() {
  console.log("==========================================================");
  console.log("🔄 RESETTING ALL USERS & CREATING NEW ACCOUNTS PER ROLE");
  console.log("==========================================================");

  try {
    await mongoose.connect(env.mongoUri);
    console.log("✅ Connected to MongoDB:", env.mongoUri);

    // 1. Clear all existing user accounts
    const deleteResult = await User.deleteMany({});
    console.log(`🗑️ Cleared ${deleteResult.deletedCount} existing user account(s) from MongoDB.`);

    // 2. Define fresh password hash
    const passwordHash = await bcrypt.hash("FarmFusion@2026", 10);

    // 3. Define new users for each role
    const newRoleUsers = [
      // FarmFusion Domain Accounts
      {
        fullName: "Builder Superadmin",
        email: "admin@farmfusion.com",
        role: "BUILDER_ADMIN",
        passwordHash,
        bio: "Master System Architect & Platform Builder Superadmin",
        location: "Bengaluru, Karnataka",
        isVerified: true,
      },
      {
        fullName: "District Agriculture Admin",
        email: "clientadmin@farmfusion.com",
        role: "CLIENT_ADMIN",
        passwordHash,
        bio: "State Agricultural Board Administrator & Oversight Officer",
        location: "Mysuru, Karnataka",
        isVerified: true,
      },
      {
        fullName: "Ramesh Patel",
        email: "farmer@farmfusion.com",
        role: "FARMER",
        passwordHash,
        bio: "Organic Cotton & Paddy Farmer, 12 Acres in Mandya Valley",
        phone: "+91 98450 12345",
        location: "Mandya, Karnataka",
        isVerified: true,
      },
      {
        fullName: "Dr. K. Swaminathan",
        email: "expert@farmfusion.com",
        role: "EXPERT",
        passwordHash,
        bio: "Senior Agronomist & ICAR-Accredited Plant Pathologist with 18 years clinical field experience",
        phone: "+91 94480 54321",
        location: "UAS Dharwad, Karnataka",
        specialization: "Crop Pathology, Soil Health & Integrated Pest Management (IPM)",
        experience: 18,
        consultationFee: 499,
        rating: 4.95,
        totalReviews: 87,
        isVerified: true,
        isAvailable: true,
        languages: ["English", "Kannada", "Hindi"],
      },
      {
        fullName: "Arjun Verma",
        email: "student@farmfusion.com",
        role: "STUDENT",
        passwordHash,
        bio: "B.Sc (Hons) Agriculture, Final Year Scholar at University of Agricultural Sciences (UAS)",
        location: "Bengaluru, Karnataka",
        isVerified: true,
      },
      {
        fullName: "Prof. Ananya Sen",
        email: "professor@farmfusion.com",
        role: "PROFESSOR",
        passwordHash,
        bio: "Professor of Agronomy & Chair of Soil Science, UAS Bangalore",
        location: "Bengaluru, Karnataka",
        specialization: "Soil Microbiology & Precision Agronomy",
        experience: 22,
        consultationFee: 750,
        rating: 4.98,
        totalReviews: 120,
        isVerified: true,
        isAvailable: true,
        languages: ["English", "Hindi", "Bengali"],
      },
      {
        fullName: "Dr. Rajesh Sharma",
        email: "scientist@farmfusion.com",
        role: "SCIENTIST",
        passwordHash,
        bio: "Principal Scientist at Central Arid Zone Research Institute",
        location: "Jodhpur, Rajasthan",
        specialization: "Drought Resilience, Dryland Cereals & Genetic Crop Enhancement",
        experience: 16,
        consultationFee: 600,
        rating: 4.92,
        totalReviews: 64,
        isVerified: true,
        isAvailable: true,
        languages: ["English", "Hindi"],
      },
    ];

    console.log("\n🌱 Creating new accounts for each role...");
    const createdUsers = [];
    for (const u of newRoleUsers) {
      const created = await User.create(u);
      createdUsers.push(created);
      console.log(` -> [${created.role}] ${created.fullName} (${created.email}) — ID: ${created._id}`);
    }

    console.log("\n==========================================================");
    console.log(`✅ Successfully initialized ${createdUsers.length} fresh role-based user accounts!`);
    console.log("   Password for initialized accounts: FarmFusion@2026");
    console.log("==========================================================");
  } catch (err) {
    console.error("❌ Error resetting users:", err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log("Disconnected from MongoDB.");
  }
}

resetAndCreateUsers();
