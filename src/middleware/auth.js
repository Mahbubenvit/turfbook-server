const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Authentication: আপনি কে?
async function verifyToken(req, res, next) {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ message: "Please log in" });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  const user = await User.findById(payload.id);
  if (!user) return res.status(401).json({ message: "User not found" });
  if (user.isBlocked) return res.status(403).json({ message: "Your account is blocked" });

  req.user = user;
  next();
}

// Authorization: আপনার কি অনুমতি আছে?
const verifyRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: "Forbidden" });
  }
  next();
};

module.exports = { verifyToken, verifyRole };
