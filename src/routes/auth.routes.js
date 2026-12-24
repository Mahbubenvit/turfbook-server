const router = require("express").Router();
const bcrypt = require("bcryptjs");
const { z } = require("zod");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const validate = require("../middleware/validate");
const { verifyToken } = require("../middleware/auth");
const { sendToken, cookieOptions } = require("../utils/token");

const googleClient = new OAuth2Client();

const email = z.string().trim().toLowerCase().email();
const registerSchema = z.object({
  name: z.string().trim().min(2).max(50),
  email,
  password: z.string().min(8).max(72),
  role: z.enum(["player", "owner"]).default("player"), // কেউ নিজে admin হতে পারবে না
});
const loginSchema = z.object({ email, password: z.string().min(1) });
const googleSchema = z.object({ credential: z.string().min(1) });

router.post("/register", validate(registerSchema), async (req, res) => {
  const { name, email, password, role } = req.body;
  if (await User.exists({ email })) {
    return res.status(409).json({ message: "Email already registered" });
  }
  const hash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, password: hash, role });
  sendToken(res, user, 201);
});

router.post("/login", validate(loginSchema), async (req, res) => {
  const user = await User.findOne({ email: req.body.email }).select("+password");
  const ok = user?.password && (await bcrypt.compare(req.body.password, user.password));
  if (!ok) return res.status(401).json({ message: "Wrong email or password" });
  if (user.isBlocked) return res.status(403).json({ message: "Your account is blocked" });
  sendToken(res, user);
});

router.post("/google", validate(googleSchema), async (req, res) => {
  let profile;
  try {
    // frontend থেকে আসা Google token সত্যি কিনা server-এ যাচাই করি
    const ticket = await googleClient.verifyIdToken({
      idToken: req.body.credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    profile = ticket.getPayload();
  } catch {
    return res.status(401).json({ message: "Google login failed" });
  }
  if (!profile.email_verified) return res.status(401).json({ message: "Email not verified" });

  const address = profile.email.toLowerCase();
  let user = await User.findOne({ email: address });
  if (!user) user = await User.create({ name: profile.name || address, email: address });
  if (user.isBlocked) return res.status(403).json({ message: "Your account is blocked" });
  sendToken(res, user);
});

// Demo login: reviewer-রা এক ক্লিকে demo account-এ ঢুকতে পারে, browser-এ কোনো password থাকে না।
// শুধু seed করা তিনটি demo account-এর জন্য। বন্ধ করতে server-এ DEMO_LOGINS=off দিন।
const DEMO_EMAILS = { owner: "owner@turf.com", player: "player@turf.com", admin: "admin.demo@turf.com" };
router.post("/demo", validate(z.object({ role: z.enum(["owner", "player", "admin"]) })), async (req, res) => {
  if (process.env.DEMO_LOGINS === "off") return res.status(404).json({ message: "Demo login is turned off" });
  const user = await User.findOne({ email: DEMO_EMAILS[req.body.role] });
  if (!user) return res.status(404).json({ message: "Demo account not found. Run npm run seed -- --users-only" });
  if (user.isBlocked) return res.status(403).json({ message: "Your account is blocked" });
  sendToken(res, user);
});

router.get("/me", verifyToken, (req, res) => res.json({ user: req.user }));

router.post("/logout", (req, res) => {
  res.clearCookie("token", cookieOptions).json({ message: "Logged out" });
});

module.exports = router;
