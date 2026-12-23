const Stripe = require("stripe");
const Booking = require("../models/Booking");

let client;
const stripe = () => (client ||= new Stripe(process.env.STRIPE_SECRET_KEY));

async function refund(booking) {
  if (booking.paymentStatus !== "paid") return booking;
  await stripe().refunds.create(
    { payment_intent: booking.paymentIntentId },
    { idempotencyKey: `refund-${booking._id}` } // দুবার call হলেও টাকা একবারই ফেরত যায়
  );
  return Booking.findOneAndUpdate(
    { _id: booking._id },
    { paymentStatus: "refunded" },
    { returnDocument: "after" }
  );
}

// Payment সত্যিই হয়েছে কিনা Stripe-কে জিজ্ঞেস করি। Browser-এর কথা বিশ্বাস করি না।
async function settle(booking) {
  const session = await stripe().checkout.sessions.retrieve(booking.stripeSessionId);
  if (session.payment_status !== "paid") return { booking, session };

  const paid = { paymentStatus: "paid", paymentIntentId: session.payment_intent };
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, status: "Pending" },
    { ...paid, status: "Paid" },
    { returnDocument: "after" }
  );
  if (updated) return { booking: updated, session };

  const current = await Booking.findById(booking._id);
  // বাতিল হওয়া booking-এর জন্য টাকা এলে ফেরত দিই
  if (current.status === "Cancelled" && current.paymentStatus === "unpaid") {
    current.set(paid);
    await current.save();
    return { booking: await refund(current), session };
  }
  return { booking: current, session };
}

// Payment না করা পুরনো booking slot ছেড়ে দেয়
async function releaseIfAbandoned(slot) {
  const old = await Booking.findOne({
    ...slot,
    status: "Pending",
    createdAt: { $lt: new Date(Date.now() - 31 * 60 * 1000) },
  });
  if (!old) return;
  if (old.stripeSessionId) {
    const { session } = await settle(old);
    if (session.status !== "expired") return;
  }
  await Booking.findOneAndUpdate(
    { _id: old._id, status: "Pending" },
    { status: "Cancelled", active: false }
  );
}

module.exports = { stripe, settle, refund, releaseIfAbandoned };
