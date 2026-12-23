const mongoose = require("mongoose");

let connection; // serverless-এ একই connection বারবার ব্যবহার করার জন্য

function connectDB() {
  if (!connection) {
    connection = mongoose.connect(process.env.MONGODB_URI).catch((err) => {
      connection = undefined; // fail করলে পরের request-এ আবার চেষ্টা হবে
      throw err;
    });
  }
  return connection;
}

module.exports = connectDB;
