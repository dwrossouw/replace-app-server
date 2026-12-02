const mongoose = require("mongoose");
const HttpError = require("./httpError.utils");

async function runTransaction(work) {
  let session;
  try {
    session = await mongoose.startSession();
    return await session.withTransaction(() => work(session));
  } finally {
    if (session) {
      try { await session.endSession(); } catch (error) { console.error("Session cleanup failed:", error); }
    }
  }
}

function respondToError(res, error) {
  if (error instanceof HttpError) {
    return res.status(error.statusCode).json({ message: error.message, ...(error.forbiddenFields ? { forbiddenFields: error.forbiddenFields } : {}) });
  }
  if (error.code === 11000) return res.status(409).json({ message: "You already have a claim for this listing." });
  if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ message: "Invalid data." });
  console.error(error);
  return res.status(500).json({ message: "Internal server error." });
}
module.exports = { runTransaction, respondToError };
