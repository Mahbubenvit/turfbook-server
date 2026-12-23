const jwt = require("jsonwebtoken");

const cookieOptions = {
  httpOnly: true, // browser-এর JavaScript এই cookie পড়তে পারে না
  secure: process.env.NODE_ENV === "production", // live site-এ শুধু HTTPS
  sameSite: "lax",
};

function sendToken(res, user, status = 200) {
  // token-এ শুধু user id রাখি; role প্রতিবার database থেকে পড়া হয়
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
  res.cookie("token", token, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
  const { _id, name, email, role } = user;
  res.status(status).json({ user: { _id, name, email, role } });
}

module.exports = { sendToken, cookieOptions };
