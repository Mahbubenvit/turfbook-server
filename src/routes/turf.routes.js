const router = require("express").Router();
const { z } = require("zod");
const { isValidObjectId } = require("mongoose");
const Turf = require("../models/Turf");
const Booking = require("../models/Booking");
const validate = require("../middleware/validate");
const { verifyToken, verifyRole } = require("../middleware/auth");

const fields = {
  name: z.string().trim().min(3).max(80),
  location: z.string().trim().min(2).max(100),
  sport: z.enum(["football", "cricket", "basketball", "tennis", "badminton"]),
  pricePerHour: z.number().int().positive(),
  openHour: z.number().int().min(0).max(23),
  closeHour: z.number().int().min(1).max(24),
  players: z.number().int().min(1).max(100).optional(),
  description: z.string().max(1000).optional(),
  imageUrl: z.union([z.url({ protocol: /^https$/ }), z.literal("")]).optional(),
};
const createSchema = z.object(fields);
const updateSchema = createSchema.partial();

const listSchema = z.object({
  search: z.string().trim().max(50).optional(),
  sport: fields.sport.optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(30).default(9),
});

const sorts = { newest: "-createdAt", price_asc: "pricePerHour", price_desc: "-pricePerHour" };

// search-এ লেখা বিশেষ চিহ্ন যেন regex হিসেবে কাজ না করে
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Public: সবাই turf দেখতে পারবে
router.get("/", async (req, res) => {
  const result = listSchema.safeParse(req.query);
  if (!result.success) return res.status(400).json({ message: "Invalid query" });
  const { search, sport, minPrice, maxPrice, sort, page, limit } = result.data;

  const filter = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: regex }, { location: regex }];
  }
  if (sport) filter.sport = sport;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.pricePerHour = {};
    if (minPrice !== undefined) filter.pricePerHour.$gte = minPrice;
    if (maxPrice !== undefined) filter.pricePerHour.$lte = maxPrice;
  }

  const [turfs, total] = await Promise.all([
    Turf.find(filter)
      .sort(`${sorts[sort]} _id`) // একই দামের turf যেন দুই page-এ না আসে
      .skip((page - 1) * limit)
      .limit(limit),
    Turf.countDocuments(filter),
  ]);

  res.json({ turfs, total, page, totalPages: Math.ceil(total / limit) });
});

// Public: filter-এর জন্য তথ্য (sport অনুযায়ী সংখ্যা, দামের সীমা, জনপ্রিয় এলাকা)
router.get("/meta", async (req, res) => {
  const [sports, price, locations] = await Promise.all([
    Turf.aggregate([{ $group: { _id: "$sport", count: { $sum: 1 } } }]),
    Turf.aggregate([{ $group: { _id: null, min: { $min: "$pricePerHour" }, max: { $max: "$pricePerHour" }, total: { $sum: 1 } } }]),
    // "Gulshan, Dhaka" থেকে শহরের নাম (শেষ অংশ) নিয়ে শহর অনুযায়ী গুনি
    Turf.aggregate([
      { $group: { _id: { $trim: { input: { $arrayElemAt: [{ $split: ["$location", ","] }, -1] } } }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 12 },
    ]),
  ]);
  res.json({
    total: price[0]?.total || 0,
    minPrice: price[0]?.min || 0,
    maxPrice: price[0]?.max || 0,
    sports: Object.fromEntries(sports.map((x) => [x._id, x.count])),
    locations: locations.map((x) => ({ name: x._id, count: x.count })),
  });
});

// Owner-এর নিজের turf (/:id-এর আগে থাকতে হবে)
router.get("/mine", verifyToken, verifyRole("owner"), async (req, res) => {
  res.json({ turfs: await Turf.find({ owner: req.user._id }).sort("-createdAt") });
});

// id দিয়ে turf খুঁজে req.turf-এ রাখে
async function loadTurf(req, res, next) {
  const { id } = req.params;
  const turf = isValidObjectId(id) ? await Turf.findById(id) : null;
  if (!turf) return res.status(404).json({ message: "Turf not found" });
  req.turf = turf;
  next();
}

// Ownership check: নিজের turf না হলে বদলানো যাবে না (admin ছাড়া)
function ownerOrAdmin(req, res, next) {
  if (req.user.role !== "admin" && String(req.turf.owner) !== req.user.id) {
    return res.status(403).json({ message: "This is not your turf" });
  }
  next();
}

const canManage = [verifyToken, verifyRole("owner", "admin"), loadTurf, ownerOrAdmin];

router.get("/:id", loadTurf, (req, res) => res.json({ turf: req.turf }));

router.post("/", verifyToken, verifyRole("owner"), validate(createSchema), async (req, res) => {
  if (req.body.openHour >= req.body.closeHour) {
    return res.status(400).json({ message: "Closing hour must be after opening hour" });
  }
  const turf = await Turf.create({ ...req.body, owner: req.user._id });
  res.status(201).json({ turf });
});

router.patch("/:id", canManage, validate(updateSchema), async (req, res) => {
  req.turf.set(req.body);
  if (req.turf.openHour >= req.turf.closeHour) {
    return res.status(400).json({ message: "Closing hour must be after opening hour" });
  }
  await req.turf.save();
  res.json({ turf: req.turf });
});

router.delete("/:id", canManage, async (req, res) => {
  if (await Booking.exists({ turf: req.turf._id, active: true, status: { $ne: "Completed" } })) {
    return res.status(400).json({ message: "This turf has running bookings" });
  }
  await req.turf.deleteOne();
  res.json({ message: "Turf deleted" });
});

module.exports = router;
