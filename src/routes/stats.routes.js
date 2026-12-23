const router = require("express").Router();
const User = require("../models/User");
const Turf = require("../models/Turf");
const Booking = require("../models/Booking");
const { verifyToken } = require("../middleware/auth");

router.use(verifyToken);

const STATUSES = ["Pending", "Paid", "Approved", "Completed", "Cancelled"];

// { _id: "Paid", count: 3 } list-কে { Pending: 0, Paid: 3, ... } বানাই
const byStatus = (rows) => {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  rows.forEach((r) => (out[r._id] = r.count));
  return out;
};

// গত ৭ দিনের প্রতিদিনের booking ও আয় (বাংলাদেশ সময়ে), খালি দিনও 0 দিয়ে ভরি
async function lastSevenDays(match) {
  const since = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  since.setHours(0, 0, 0, 0);
  const rows = await Booking.aggregate([
    { $match: { ...match, createdAt: { $gte: since } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "+06:00" } },
        bookings: { $sum: 1 },
        revenue: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0] } },
      },
    },
  ]);
  const found = Object.fromEntries(rows.map((r) => [r._id, r]));
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() + 6 * 60 * 60 * 1000 - (6 - i) * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    return { day, bookings: found[day]?.bookings || 0, revenue: found[day]?.revenue || 0 };
  });
}

const statusCounts = (match) =>
  Booking.aggregate([{ $match: match }, { $group: { _id: "$status", count: { $sum: 1 } } }]);

const sumPaid = async (match) => {
  const [row] = await Booking.aggregate([
    { $match: { ...match, paymentStatus: "paid" } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  return row?.total || 0;
};

router.get("/", async (req, res) => {
  const { role, _id } = req.user;

  if (role === "player") {
    const match = { player: _id };
    const [statuses, spent, daily] = await Promise.all([
      statusCounts(match), sumPaid(match), lastSevenDays(match),
    ]);
    const bookings = byStatus(statuses);
    return res.json({
      role,
      totals: { bookings: Object.values(bookings).reduce((a, b) => a + b, 0), spent },
      bookings,
      daily,
    });
  }

  if (role === "owner") {
    const turfs = await Turf.find({ owner: _id }).select("_id");
    const match = { turf: { $in: turfs.map((t) => t._id) } };
    const [statuses, revenue, daily] = await Promise.all([
      statusCounts(match), sumPaid(match), lastSevenDays(match),
    ]);
    const bookings = byStatus(statuses);
    return res.json({
      role,
      totals: { turfs: turfs.length, bookings: Object.values(bookings).reduce((a, b) => a + b, 0), revenue },
      bookings,
      daily,
    });
  }

  // admin
  const [users, blocked, turfs, statuses, revenue, daily] = await Promise.all([
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    User.countDocuments({ isBlocked: true }),
    Turf.countDocuments(),
    statusCounts({}),
    sumPaid({}),
    lastSevenDays({}),
  ]);
  const bookings = byStatus(statuses);
  const roles = { player: 0, owner: 0, admin: 0 };
  users.forEach((u) => (roles[u._id] = u.count));
  res.json({
    role,
    totals: {
      users: Object.values(roles).reduce((a, b) => a + b, 0),
      blocked,
      turfs,
      bookings: Object.values(bookings).reduce((a, b) => a + b, 0),
      revenue,
    },
    roles,
    bookings,
    daily,
  });
});

module.exports = router;
