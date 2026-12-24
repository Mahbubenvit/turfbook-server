const router = require("express").Router();
const { z } = require("zod");
const { isValidObjectId } = require("mongoose");
const Booking = require("../models/Booking");
const Turf = require("../models/Turf");
const validate = require("../middleware/validate");
const { verifyToken, verifyRole } = require("../middleware/auth");
const { stripe, settle, refund, releaseIfAbandoned } = require("../utils/payment");

// বাংলাদেশি নম্বর (+8801712345678, 017 1234 5678...) জমা হয় 01712345678 রূপে।
// অন্য দেশের নম্বর +49 1766 0378672 ধরনের হলে + আর সংখ্যা রেখে জমা হয়।
const phone = z
  .string()
  .transform((v) => v.replace(/[\s\-().]/g, ""))
  .refine((v) => /^(\+?88)?01\d{9}$/.test(v) || /^\+[1-9]\d{7,14}$/.test(v), "Enter a valid mobile number, like 01712345678 or +491766037867")
  .transform((v) => (/^(\+?88)?01\d{9}$/.test(v) ? v.slice(-11) : v));
const createSchema = z.object({
  turfId: z.string().refine(isValidObjectId, "Invalid turf"),
  date: z.iso.date(),
  hour: z.number().int().min(0).max(23),
  contactName: z.string().trim().min(2, "Enter your name").max(60),
  phone,
  address: z.string().trim().min(5, "Enter your address").max(200),
});

// Public: কোন কোন ঘণ্টা আগে থেকে booked
router.get("/slots", async (req, res) => {
  const { turfId, date } = req.query;
  if (!isValidObjectId(turfId) || !z.iso.date().safeParse(date).success) {
    return res.status(400).json({ message: "turfId and date are required" });
  }
  const bookings = await Booking.find({ turf: turfId, date, active: true });
  res.json({ bookedHours: bookings.map((b) => b.hour) });
});

router.use(verifyToken); // নিচের সব route-এ login লাগবে

router.post("/", verifyRole("player"), validate(createSchema), async (req, res) => {
  const { turfId, date, hour, phone, contactName, address } = req.body;
  const turf = await Turf.findById(turfId);
  if (!turf) return res.status(404).json({ message: "Turf not found" });
  if (hour < turf.openHour || hour >= turf.closeHour) {
    return res.status(400).json({ message: "Turf is closed at this hour" });
  }
  // বাংলাদেশ সময় (+06:00) ধরে অতীতের slot আটকাই
  if (new Date(`${date}T${String(hour).padStart(2, "0")}:00:00+06:00`) <= new Date()) {
    return res.status(400).json({ message: "This time has already passed" });
  }

  await releaseIfAbandoned({ turf: turf._id, date, hour });

  let booking;
  try {
    // দাম আসে database থেকে, browser থেকে নয়
    booking = await Booking.create({
      turf: turf._id, player: req.user._id, date, hour, phone, contactName, address, amount: turf.pricePerHour,
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "This slot is already booked" });
    throw err;
  }

  try {
    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      customer_email: req.user.email,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "bdt",
          unit_amount: booking.amount * 100, // Stripe পয়সায় হিসাব নেয়
          product_data: { name: `${turf.name}, ${date}, ${hour}:00` },
        },
      }],
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${process.env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.CLIENT_URL}/dashboard/bookings`,
    });
    booking.stripeSessionId = session.id;
    await booking.save();
    res.status(201).json({ booking, url: session.url });
  } catch (err) {
    console.error("Stripe checkout failed:", err.type || err.name, "-", err.message);
    await booking.deleteOne(); // payment page না হলে slot ধরে রাখি না
    throw err;
  }
});

router.post("/confirm", verifyRole("player"), async (req, res) => {
  const sessionId = String(req.body?.sessionId || "");
  const found = sessionId && (await Booking.findOne({ stripeSessionId: sessionId, player: req.user._id }));
  if (!found) return res.status(404).json({ message: "Booking not found" });
  const { booking } = await settle(found);
  if (booking.paymentStatus === "unpaid") {
    return res.status(402).json({ message: "Payment not completed" });
  }
  await booking.populate("turf", "name location sport");
  // রসিদে দেখানোর জন্য কোন card দিয়ে টাকা দেওয়া হয়েছে (শুধু brand ও শেষ ৪ সংখ্যা)
  let card = null;
  if (booking.paymentIntentId) {
    try {
      const intent = await stripe().paymentIntents.retrieve(booking.paymentIntentId, { expand: ["payment_method"] });
      const c = intent.payment_method?.card;
      if (c) card = { brand: c.brand, last4: c.last4 };
    } catch {
      /* card তথ্য না পেলেও booking ঠিকই দেখাই */
    }
  }
  res.json({ booking, card });
});

const list = async (res, filter) => {
  const bookings = await Booking.find(filter)
    .populate("turf", "name location")
    .populate("player", "name email")
    .sort("-createdAt");
  res.json({ bookings });
};

router.get("/mine", verifyRole("player"), (req, res) => list(res, { player: req.user._id }));

router.get("/owner", verifyRole("owner"), async (req, res) => {
  const turfs = await Turf.find({ owner: req.user._id });
  await list(res, { turf: { $in: turfs.map((t) => t._id) } });
});

router.get("/", verifyRole("admin"), (req, res) => list(res, {}));

async function loadBooking(req, res, next) {
  const { id } = req.params;
  const booking = isValidObjectId(id) ? await Booking.findById(id) : null;
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  req.booking = booking;
  next();
}

// Ownership check
function ownBooking(req, res, next) {
  if (String(req.booking.player) !== req.user.id) {
    return res.status(403).json({ message: "This is not your booking" });
  }
  next();
}
const mine = [verifyRole("player"), loadBooking, ownBooking];

// status আগের মতো থাকলে তবেই বদলাই
const changeStatus = (booking, status) =>
  Booking.findOneAndUpdate(
    { _id: booking._id, status: booking.status },
    { status, active: status !== "Cancelled" },
    { returnDocument: "after" }
  );

router.patch("/:id", mine, validate(z.object({ phone })), async (req, res) => {
  req.booking.phone = req.body.phone;
  await req.booking.save();
  res.json({ booking: req.booking });
});

// বাতিল করে দরকার হলে refund দেয়। player ও admin দুজনেই এটা ব্যবহার করে।
async function cancelAndRefund(booking) {
  const retryRefund = booking.status === "Cancelled" && booking.paymentStatus === "paid";
  if (!retryRefund) {
    booking = await changeStatus(booking, "Cancelled");
    if (!booking) return null; // মাঝখানে অন্য কেউ বদলে ফেলেছে
    if (booking.paymentStatus === "unpaid" && booking.stripeSessionId) {
      // payment page বন্ধ করি; আগেই টাকা দিয়ে ফেললে settle সেটা ফেরত দেবে
      await stripe().checkout.sessions.expire(booking.stripeSessionId).catch(() => {});
      booking = (await settle(booking)).booking;
    }
  }
  return refund(booking);
}

router.patch("/:id/cancel", mine, async (req, res) => {
  const booking = req.booking;
  const retryRefund = booking.status === "Cancelled" && booking.paymentStatus === "paid";
  if (!retryRefund) {
    if (!["Pending", "Paid", "Approved"].includes(booking.status)) {
      return res.status(400).json({ message: `A ${booking.status} booking cannot be cancelled` });
    }
    // টাকা দেওয়া booking slot শুরুর আগে পর্যন্তই বাতিল (ও refund) করা যায়
    const slotStart = new Date(`${booking.date}T${String(booking.hour).padStart(2, "0")}:00:00+06:00`);
    if (booking.paymentStatus === "paid" && slotStart <= new Date()) {
      return res.status(400).json({ message: "This slot has already started, so it cannot be cancelled" });
    }
  }
  const result = await cancelAndRefund(booking);
  if (!result) return res.status(409).json({ message: "Booking changed, please reload" });
  res.json({ booking: result });
});

// Admin: যেকোনো booking বাতিল ও refund (যেমন বিরোধ মেটাতে), সময়ের সীমা ছাড়া
router.patch("/:id/admin-cancel", verifyRole("admin"), loadBooking, async (req, res) => {
  const booking = req.booking;
  const retryRefund = booking.status === "Cancelled" && booking.paymentStatus === "paid";
  if (!retryRefund && !["Pending", "Paid", "Approved"].includes(booking.status)) {
    return res.status(400).json({ message: `A ${booking.status} booking cannot be cancelled` });
  }
  const result = await cancelAndRefund(booking);
  if (!result) return res.status(409).json({ message: "Booking changed, please reload" });
  res.json({ booking: result });
});

// কোন status থেকে কোন status-এ যাওয়া যায়
const allowed = { Paid: ["Approved", "Cancelled"], Approved: ["Completed", "Cancelled"] };
const statusSchema = z.object({ status: z.enum(["Approved", "Completed", "Cancelled"]) });

router.patch("/:id/status", verifyRole("owner"), loadBooking, validate(statusSchema), async (req, res) => {
  const turf = await Turf.findById(req.booking.turf);
  if (!turf || String(turf.owner) !== req.user.id) {
    return res.status(403).json({ message: "This booking is not for your turf" });
  }
  const { status } = req.body;
  let booking = req.booking;
  const retryRefund = status === "Cancelled" && booking.status === "Cancelled" && booking.paymentStatus === "paid";
  if (!retryRefund) {
    if (!allowed[booking.status]?.includes(status)) {
      return res.status(400).json({ message: `Cannot change ${booking.status} to ${status}` });
    }
    booking = await changeStatus(booking, status);
    if (!booking) return res.status(409).json({ message: "Booking changed, please reload" });
  }
  res.json({ booking: status === "Cancelled" ? await refund(booking) : booking });
});

router.delete("/:id", mine, async (req, res) => {
  if (req.booking.status !== "Cancelled" || req.booking.paymentStatus !== "unpaid") {
    return res.status(400).json({ message: "Only cancelled, unpaid bookings can be deleted" });
  }
  await req.booking.deleteOne();
  res.json({ message: "Booking deleted" });
});

module.exports = router;
