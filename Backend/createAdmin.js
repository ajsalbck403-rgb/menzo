// Run:  node createAdmin.js admin@example.com "YourPassword123" "Admin Name"
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/userModel");

(async () => {
  const [email, password, name = "MENZO Admin"] = process.argv.slice(2);

  if (!email || !password) {
    console.log('Usage: node createAdmin.js <email> "<password>" ["Name"]');
    process.exit(1);
  }

  if (password.length < 8) {
    console.log("Password must be at least 8 characters.");
    process.exit(1);
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const normalized = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    const existing = await User.findOne({ email: normalized });

    if (existing) {
      existing.role = "admin";
      existing.isVerified = true;
      existing.passwordHash = passwordHash;
      await existing.save();
      console.log(`Updated ${normalized} as admin.`);
    } else {
      await User.create({
        name: name.trim(),
        email: normalized,
        passwordHash,
        role: "admin",
        isVerified: true,
      });
      console.log(`Admin created: ${normalized}`);
    }
  } catch (error) {
    console.error("Failed:", error.message);
  } finally {
    await mongoose.disconnect();
  }
})();