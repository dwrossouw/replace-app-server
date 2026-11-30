// Load environment variables from a local .env file when the file is available.
try {
  process.loadEnvFile();
} catch (error) {
  // Continue with process-provided variables or defaults if no .env file exists.
  console.warn(".env file not found, using default environment values.");
}

// Import Express and create one application instance for the entire server.
const express = require("express");
const app = express();

// Import the database connection function.
const connectDB = require("./db");

// Apply shared CORS, logging, proxy, JSON, and form parsing configuration.
const config = require("./config");
config(app);

// Simple health/test route used to confirm that the server is responding.
app.get("/", (req, res, next)=>{
  res.json("All good in the hood.")
})

// Mount the API route modules below the common /api URL prefix.
const indexRouter = require("./routes/index.routes");
app.use("/api", indexRouter);

// Register the 404 and general error handlers after all application routes.
const handleErrors = require("./errors");
handleErrors(app);

// Use the environment's port when provided, otherwise fall back to port 5005.
const PORT = process.env.PORT || 5005;

// Connect to MongoDB before starting the HTTP server.
async function startServer() {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(
        `Server listening. Local access on http://localhost:${PORT}`
      );
    });
  } catch (error) {
    console.error("Failed to start the server:", error.message);
    process.exit(1);
  }
}

// Initialize the server.
startServer();
