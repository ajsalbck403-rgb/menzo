// Run:  node checkTransactions.js     (from the Backend folder)
// Orders and stock changes need MongoDB transactions, and transactions only
// work on a replica set. This script tells you if your database is ready.
require("dotenv").config();
const mongoose = require("mongoose");

const COLLECTION = "transaction_check";

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await mongoose.connection
          .collection(COLLECTION)
          .insertOne({ checkedAt: new Date() }, { session });
      });
    } finally {
      await session.endSession();
    }

    await mongoose.connection.collection(COLLECTION).drop().catch(() => {});
    console.log("OK: transactions work. Your database is ready for orders.");
  } catch (error) {
    const message = String(error.message || error);

    if (/replica set|mongos|Transaction numbers|retryable writes|retryWrites/i.test(message)) {
      console.log("NOT READY: this MongoDB is not a replica set, so transactions are not allowed.");
      console.log("Turn it into a single-node replica set (see the steps), or use MongoDB Atlas.");
    } else if (/ECONNREFUSED|ENOTFOUND|selection timed out/i.test(message)) {
      console.log("CANNOT CONNECT: check that MongoDB is running and MONGODB_URI is correct.");
      console.log(message);
    } else {
      console.log("FAILED:", message);
    }
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
