const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema(
  {
    turf: { type: mongoose.Schema.Types.ObjectId, ref: "Turf", required: true },
    player: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true }, // "2026-12-25"
    hour: { type: Number, required: true }, // 18 মানে সন্ধ্যা ৬টা-৭টা
    contactName: { type: String, trim: true },
    phone: { type: String, required: true },
    address: { type: String, trim: true },
    amount: { type: Number, required: true },
    status: {
      type: String,
      enum: ["Pending", "Paid", "Approved", "Completed", "Cancelled"],
      default: "Pending",
    },
    paymentStatus: { type: String, enum: ["unpaid", "paid", "refunded"], default: "unpaid" },
    active: { type: Boolean, default: true }, // true হলে slot-টা ধরা আছে
    stripeSessionId: String,
    paymentIntentId: String,
  },
  { timestamps: true }
);

// Business rule: একই turf, তারিখ ও ঘণ্টায় একটাই active booking।
// দুজন একই মুহূর্তে চেষ্টা করলেও database একজনকে আটকে দেয়।
bookingSchema.index(
  { turf: 1, date: 1, hour: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);

module.exports = mongoose.model("Booking", bookingSchema);
