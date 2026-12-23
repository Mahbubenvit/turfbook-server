const mongoose = require("mongoose");

const turfSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    sport: { type: String, enum: ["football", "cricket", "basketball", "tennis", "badminton"], required: true },
    pricePerHour: { type: Number, required: true, min: 1 },
    openHour: { type: Number, required: true, min: 0, max: 23 },
    closeHour: { type: Number, required: true, min: 1, max: 24 },
    players: { type: Number, default: 10, min: 1, max: 100 },
    description: { type: String, default: "" },
    imageUrl: { type: String, default: "" },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Turf", turfSchema);
