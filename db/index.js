const mongoose = require("mongoose");

// Establish the MongoDB connection during server startup.
async function connectDB() {
  // Ensure the database connection string is available.
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not defined.");
  }

  // Establish the connection and wait until it is successful.
  const response = await mongoose.connect(process.env.MONGODB_URI);

  // Log the name of the connected database.
  const dbName = response.connection.name;

  console.log(`Connected to MongoDB database: ${dbName}`);
}

module.exports = connectDB;