// Run ONCE:  node migrate.js
require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/userModel");

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const result = await User.collection.updateMany(
      { isVerified: { $exists: false } },
      { $set: { isVerified: true } }
    );
    console.log(`Updated ${result.modifiedCount} existing user(s).`);
  } catch (error) {
    console.error("Migration failed:", error.message);
  } finally {
    await mongoose.disconnect();
  }
})();