require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const connectDB = require("./config/db");

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get("/", (req, res) => res.json({ message: "Turf API is running" }));

app.use(async (req, res, next) => {
  await connectDB();
  next();
});

app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/admin", require("./routes/admin.routes"));
app.use("/api/turfs", require("./routes/turf.routes"));
app.use("/api/bookings", require("./routes/booking.routes"));
app.use("/api/stats", require("./routes/stats.routes"));

app.use((req, res) => res.status(404).json({ message: "Route not found" }));

// Express 5-এ async function-এর error নিজে থেকেই এখানে আসে
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({ message: status === 500 ? "Something went wrong" : err.message });
});

module.exports = app;
