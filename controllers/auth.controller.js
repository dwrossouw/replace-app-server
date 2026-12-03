const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User.model");

// POST Register a new user after validating the submitted account details.
const signup = async (req, res) => {
  // Read the submitted signup values safely.
  const { fullName, displayName, email, password, neighbourhood } =
    req.body ?? {};

  // Validate required fields and their data types.
  if (
    typeof fullName !== "string" ||
    !fullName.trim() ||
    typeof displayName !== "string" ||
    !displayName.trim() ||
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password ||
    (neighbourhood !== undefined && typeof neighbourhood !== "string")
  ) {
    res.status(400).json({
      message: "Invalid or missing signup information.",
    });
    return;
  }

  // Normalise the email address for consistent account identification.
  const normalizedEmail = email.trim().toLowerCase();

  // Require an email containing a local part, @ symbol, and domain.
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (emailRegex.test(normalizedEmail) === false) {
    res
      .status(400)
      .json({ message: "Email address is not in the correct format." });
    return;
  }

  // Require 6-20 characters, with lowercase, uppercase, and numeric characters.
  // Common special characters are permitted by the final character range.
  const passwordRegex =
    /^(?=.*[0-9])(?=.*[a-z])(?=.*[A-Z])[A-Za-z0-9!@#$%^&*(),.?":{}|<>_-]{6,20}$/;

  if (passwordRegex.test(password) === false) {
    res.status(400).json({
      message:
        "Password does not match the requirements: minimum 6 characters,maximum 20 characters, must include lowercase and uppercase characters and a number or numbers. Special characters are allowed.",
    });
    return;
  }

  // Check for an existing account before creating another one with the same email.
  const foundUser = await User.findOne({
    email: normalizedEmail,
  });
  if (foundUser) {
    res.status(400).json({ message: "Email already in use." });
    return;
  }

  // Hash the password with a cost factor of 12. The original plain-text password is never saved to the database.
  const passwordHash = await bcrypt.hash(password, 12);

  // Build the user document with the validated information and password hash.
  const newUser = {
    fullName: fullName.trim(),
    displayName: displayName.trim(),
    email: normalizedEmail,
    passwordHash: passwordHash,
    neighbourhood: neighbourhood?.trim(),
  };

  // Persist the new account and return a success response only after creation succeeds.
  try {
    await User.create(newUser);

    res.status(201).json({ message: "User created." });
  } catch (error) {
    if (error.code === 11000) {
      res.status(400).json({ message: "Email already in use." });
      return;
    }

    throw error;
  }
};

// POST Authenticate an existing user and issue a one-day JSON Web Token.
const login = async (req, res) => {
  // Retrieve the credentials supplied by the client safely.
  const { email, password } = req.body ?? {};

  // Validate the credentials before performing database operations.
  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    res.status(400).json({
      message: "A valid email and password are required.",
    });
    return;
  }

  // Normalise the email address for consistent account identification.
  const normalizedEmail = email.trim().toLowerCase();

  // Find the account with this email. PasswordHash is normally excluded from model queries, so select it explicitly because login needs it for comparison.
  const foundUser = await User.findOne({
    email: normalizedEmail,
  }).select("+passwordHash");

  // Return a generic response to avoid revealing registered accounts.
  if (!foundUser) {
    res.status(401).json({
      message: "Invalid email or password.",
    });
    return;
  }

  // Compare the plain-text login password with the bcrypt hash stored for this user.
  const isPasswordCorrect = await bcrypt.compare(
    password,
    foundUser.passwordHash,
  );
  if (!isPasswordCorrect) {
    res.status(401).json({
      message: "Invalid email or password.",
    });
    return;
  }

  // Include only the user identity and role in the signed JWT payload.
  const payload = {
    _id: foundUser._id,
    role: foundUser.role,
  };

  // Sign the payload with the server secret and make the token expire after one day.
  const authToken = jwt.sign(payload, process.env.TOKEN_SECRET, {
    expiresIn: "1d",
  });
  // Return the token and a copy of the non-sensitive payload to the client.
  res.status(200).json({ authToken, payload });
};

// GET Verify the Bearer token and retrieve the current user's information.
// Return a safe user object without exposing private information.
const verifyUser = async (req, res) => {
  //Find the updated information in the db
  const foundUser = await User.findById(req.payload._id).select("+location");

  if (!foundUser) {
    res.status(401).json({ message: "User not found with that id." });
    return;
  }

  const hasLocation = foundUser.location ? true : false;

  const userData = {
    _id: foundUser._id,
    displayName: foundUser.displayName,
    role: foundUser.role,
    neighbourhood: foundUser.neighbourhood ?? null,
    hasLocation: hasLocation,
    location: foundUser.location ?? null,
  };

  res.set("Cache-Control", "no-store");
  res.status(200).json(userData);
};

module.exports = { signup, login, verifyUser };
