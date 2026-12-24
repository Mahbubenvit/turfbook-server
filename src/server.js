const app = require("./app");

// দরকারি setting না থাকলে শুরুতেই log-এ জানাই (শুধু নাম, মান নয়)
const required = ["MONGODB_URI", "JWT_SECRET", "GOOGLE_CLIENT_ID", "CLIENT_URL", "STRIPE_SECRET_KEY"];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) console.warn(`WARNING: missing environment variables: ${missing.join(", ")}`);
if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_SECRET_KEY.startsWith("sk_")) {
  console.warn("WARNING: STRIPE_SECRET_KEY should start with sk_test_ or sk_live_");
}
if (process.env.CLIENT_URL && !/^https?:\/\/[^/]+$/.test(process.env.CLIENT_URL)) {
  console.warn("WARNING: CLIENT_URL should look like https://your-site.vercel.app with no trailing slash or path");
}

const port = process.env.PORT || 5001;
app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Server running on http://localhost:${port}`);
});