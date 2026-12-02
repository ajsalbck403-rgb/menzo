require("dotenv").config();
const app = require("./server/app");
const { connectDatabase } = require("./config/database");

const PORT = Number(process.env.PORT) || 5000;

connectDatabase()
  .then(() => {
    console.log("MongoDB connected");
    app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
    process.exitCode = 1;
  });

