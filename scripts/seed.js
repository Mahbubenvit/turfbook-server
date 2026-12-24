// নমুনা account ও turf দিয়ে database ভরে: npm run seed
// শুধু demo account বানাতে (turf না ছুঁয়ে): npm run seed -- --users-only
// নিজের seed করা turf আগে মুছে নতুন করে বানায়, তাই বারবার চালানো যায়।
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const connectDB = require("../src/config/db");
const User = require("../src/models/User");
const Turf = require("../src/models/Turf");

const OWNER_EMAIL = "owner@turf.com";
const OWNER_PASSWORD = "Owner@12345"; // শুধু demo/test account-এর জন্য
const DEMO_ADMIN_EMAIL = "admin.demo@turf.com"; // আসল admin@turf.com আলাদা ও গোপন থাকে
const DEMO_ADMIN_PASSWORD = "Admin@12345"; // শুধু demo/test account-এর জন্য
const PLAYER_EMAIL = "player@turf.com";
const PLAYER_PASSWORD = "Player@12345"; // শুধু demo/test account-এর জন্য

// [name, location, sport, price, open, close, players, description]
const TURFS = [
  ["Gulshan Arena", "Gulshan, Dhaka", "football", 2500, 6, 24, 14, "Floodlit 7-a-side football turf with premium artificial grass and changing rooms."],
  ["Banani Sports Hub", "Banani, Dhaka", "cricket", 2200, 7, 23, 22, "Net practice and box cricket under lights, with a seating area for spectators."],
  ["Dhanmondi Kick Zone", "Dhanmondi, Dhaka", "football", 1800, 6, 23, 12, "Popular 6-a-side pitch close to Dhanmondi Lake. Easy parking."],
  ["Uttara Hoops Court", "Uttara, Dhaka", "basketball", 1500, 8, 22, 10, "Full-size indoor basketball court with a wooden floor and scoreboard."],
  ["Mirpur Smash Club", "Mirpur, Dhaka", "badminton", 600, 6, 23, 4, "Four air-conditioned badminton courts with wooden flooring and good lighting."],
  ["Bashundhara Green Field", "Bashundhara, Dhaka", "football", 2000, 6, 24, 14, "Large turf with fresh grass, drinking water and a small cafe next door."],
  ["Mohammadpur Cricket Nets", "Mohammadpur, Dhaka", "cricket", 1200, 7, 22, 12, "Affordable practice nets with bowling machine on request."],
  ["Agrabad Ace Tennis", "Agrabad, Chittagong", "tennis", 1400, 6, 21, 4, "Clay and hard tennis courts with coaching available in the evening."],
  ["Chittagong Port Turf", "Panchlaish, Chittagong", "football", 1700, 6, 23, 12, "Night football under floodlights, a short walk from the city centre."],
  ["Zindabazar Futsal", "Zindabazar, Sylhet", "football", 1600, 7, 23, 10, "Indoor futsal court, ideal for rainy days. Shoes can be rented."],
  ["Sylhet Smash Arena", "Ambarkhana, Sylhet", "badminton", 500, 7, 22, 4, "Clean, quiet courts with a lounge and snacks counter."],
  ["Khulna Riverside Ground", "Sonadanga, Khulna", "cricket", 1500, 6, 22, 22, "Spacious ground with a turf wicket for friendly matches."],
  ["Rajshahi Court Club", "Shaheb Bazar, Rajshahi", "basketball", 1100, 8, 21, 10, "Outdoor court with fresh paint and bright lights for evening games."],
  ["Cox's Beach Football", "Kolatoli, Cox's Bazar", "football", 1900, 6, 22, 12, "Play football a few steps from the sea. Sunset slots go fast."],
];

async function main() {
  await connectDB();
  const password = await bcrypt.hash(OWNER_PASSWORD, 10);
  const owner = await User.findOneAndUpdate(
    { email: OWNER_EMAIL },
    { name: "Demo Owner", password, role: "owner", isBlocked: false },
    { upsert: true, returnDocument: "after" }
  );
  await User.findOneAndUpdate(
    { email: PLAYER_EMAIL },
    { name: "Demo Player", password: await bcrypt.hash(PLAYER_PASSWORD, 10), role: "player", isBlocked: false },
    { upsert: true }
  );
  await User.findOneAndUpdate(
    { email: DEMO_ADMIN_EMAIL },
    { name: "Demo Admin", password: await bcrypt.hash(DEMO_ADMIN_PASSWORD, 10), role: "admin", isBlocked: false },
    { upsert: true }
  );
  if (process.argv.includes("--users-only")) {
    console.log(`Demo accounts ready: ${OWNER_EMAIL}, ${PLAYER_EMAIL}, ${DEMO_ADMIN_EMAIL}`);
    await mongoose.disconnect();
    return;
  }
  await Turf.deleteMany({ owner: owner._id });
  await Turf.insertMany(
    TURFS.map(([name, location, sport, pricePerHour, openHour, closeHour, players, description]) => ({
      name, location, sport, pricePerHour, openHour, closeHour, players, description, owner: owner._id,
    }))
  );
  console.log(`Seeded ${TURFS.length} turfs for ${OWNER_EMAIL}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
