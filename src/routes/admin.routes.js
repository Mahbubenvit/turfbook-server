const router = require("express").Router();
const { z } = require("zod");
const { isValidObjectId } = require("mongoose");
const User = require("../models/User");
const validate = require("../middleware/validate");
const { verifyToken, verifyRole } = require("../middleware/auth");

const PROTECTED_EMAILS = ["owner@turf.com", "player@turf.com", "admin.demo@turf.com"];

// এই router-এর সব route শুধু admin-এর জন্য
router.use(verifyToken, verifyRole("admin"));

router.get("/users", async (req, res) => {
  const users = await User.find().sort("-createdAt");
  res.json({ users });
});

const updateSchema = z
  .object({ role: z.enum(["player", "owner", "admin"]), isBlocked: z.boolean() })
  .partial();

router.patch("/users/:id", validate(updateSchema), async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid id" });
  if (id === req.user.id) {
    return res.status(400).json({ message: "You cannot change your own account" });
  }
  // demo account বদলে গেলে পরের reviewer-এর demo ভেঙে যাবে, তাই এগুলো সুরক্ষিত
  const target = await User.findById(id);
  if (!target) return res.status(404).json({ message: "User not found" });
  if (PROTECTED_EMAILS.includes(target.email)) {
    return res.status(400).json({ message: "Demo accounts are protected and cannot be changed" });
  }
  const user = await User.findByIdAndUpdate(id, req.body, { returnDocument: "after" });
  if (!user) return res.status(404).json({ message: "User not found" });
  res.json({ user });
});

module.exports = router;
