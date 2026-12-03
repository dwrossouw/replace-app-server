const HttpError = require("../utils/httpError.utils");
const {
  runTransaction,
  respondToError,
} = require("../utils/transaction.utils");
const Claim = require("../models/Claim.model");
const User = require("../models/User.model");
const Listing = require("../models/Listing.model");
const mongoose = require("mongoose");
const { createNotification } = require("../utils/notification.utils");
const { calculateDistance } = require("../utils/distance.utils");

//POST Create a new claim
const createClaim = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const requesterID = req.payload._id;
      const { id } = req.params;
      const { message, collectionAcknowledged } = req.body ?? {};

      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, "Invalid listing ID");
      }

      if (collectionAcknowledged !== true) {
        throw new HttpError(
          400,
          "You must acknowledge the collection requirements.",
        );
      }

      if (
        message !== undefined &&
        (typeof message !== "string" || message.length > 500)
      ) {
        throw new HttpError(400, "Invalid claim message.");
      }

      const requester = await User.findById(requesterID)
        .select("+location")
        .session(session);

      if (!requester) {
        throw new HttpError(401, "Requester no longer exists.");
      }

      const listing = await Listing.findById(id)
        .select("+collectionLocation")
        .session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      if (requester._id.equals(listing.giver)) {
        throw new HttpError(403, "You cannot claim your own listing.");
      }

      // Ensure the requester has a saved geographical location.
      if (!requester.location?.coordinates?.length) {
        throw new HttpError(
          400,
          "Please set your location before requesting a treasure.",
        );
      }

      // Ensure the listing has a valid collection location.
      if (!listing.collectionLocation?.coordinates?.length) {
        throw new HttpError(
          400,
          "This treasure does not have a valid collection location.",
        );
      }

      // Calculate the distance between the requester and the collection location.
      const distance = calculateDistance(
        requester.location.coordinates,
        listing.collectionLocation.coordinates,
      );

      // Enforce the maximum sharing radius of 5 km.
      if (distance > 5) {
        throw new HttpError(
          403,
          "This treasure is outside your 5 km sharing radius.",
        );
      }

      const now = new Date();

      if (
        listing.status !== "available" ||
        listing.requestsOpen !== true ||
        listing.selectedClaim !== null ||
        listing.requestDeadline <= now ||
        listing.collectionDeadline <= now
      ) {
        throw new HttpError(
          409,
          "This listing is no longer accepting requests.",
        );
      }

      const existingClaim = await Claim.findOne({
        listing: id,
        requester: requesterID,
      }).session(session);

      if (existingClaim) {
        throw new HttpError(409, "You already have a claim for this listing.");
      }

      const lockedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          status: "available",
          requestsOpen: true,
          selectedClaim: null,
          requestDeadline: { $gt: new Date() },
          collectionDeadline: { $gt: new Date() },
        },
        { $inc: { __v: 1 } },
        { session, returnDocument: "after" },
      );
      if (!lockedListing)
        throw new HttpError(
          409,
          "This listing is no longer accepting requests.",
        );
      const [newClaim] = await Claim.create(
        [
          {
            listing: id,
            requester: requesterID,
            message: message,
          },
        ],
        { session },
      );

      return { requester, listing, newClaim };
    });
    const { requester, listing, newClaim } = result;
    await createNotification(
      listing.giver,
      listing._id,
      "new_claim",
      `${requester.displayName} has requested your gift: ${listing.title}.`,
    );

    res
      .status(201)
      .json({ message: "Claim created successfully.", claimId: newClaim._id });
  } catch (error) {
    respondToError(res, error);
  }
};

// GET View all claims for particular item
const getListingClaims = async (req, res) => {
  const listingID = req.params.id;
  const giverID = req.payload._id;

  if (!mongoose.isValidObjectId(listingID)) {
    res.status(400).json({ message: "Invalid listing ID" });
    return;
  }

  const listingDetails = await Listing.findById(listingID);

  if (!listingDetails) {
    res.status(404).json({ message: "Listing not found." });
    return;
  }

  if (!listingDetails.giver.equals(giverID)) {
    res.status(403).json({ message: "Listing does not belong to user." });
    return;
  }

  const claims = await Claim.find({ listing: listingID })
    .select("+message")
    .populate("requester", "displayName neighbourhood")
    .sort({ createdAt: -1 });

  res.status(200).json(claims);
};

// PATCH Withdraw a claim
const withdrawClaim = async (req, res) => {
  const claimID = req.params.id;
  const requesterID = req.payload._id;

  // Validate the claim ID
  if (!mongoose.isValidObjectId(claimID)) {
    res.status(400).json({ message: "Invalid claim ID." });
    return;
  }

  // Retrieve the claim
  const claim = await Claim.findById(claimID);

  if (!claim) {
    res.status(404).json({ message: "Claim not found." });
    return;
  }

  // Verify claim ownership
  if (!claim.requester.equals(requesterID)) {
    res.status(403).json({
      message: "You cannot withdraw another user's claim.",
    });
    return;
  }

  // Only pending claims can be withdrawn
  if (claim.status !== "pending") {
    res.status(409).json({
      message: "Only pending claims can be withdrawn.",
    });
    return;
  }

  // Update and save the claim
  const updatedClaim = await Claim.findOneAndUpdate(
    { _id: claimID, requester: requesterID, status: "pending" },
    { $set: { status: "withdrawn" } },
    { returnDocument: "after", runValidators: true },
  );
  if (!updatedClaim) {
    res.status(409).json({ message: "Only pending claims can be withdrawn." });
    return;
  }

  // Retrieve the associated listing
  const listing = await Listing.findById(claim.listing);

  // Notify the giver
  if (listing) {
    await createNotification(
      listing.giver,
      listing._id,
      "claim_withdrawn",
      `A request for your gift "${listing.title}" has been withdrawn.`,
    );
  }

  res.status(200).json({
    message: "Claim withdrawn successfully.",
  });
};

// PATCH Reactivate a withdrawn claim
const reactivateClaim = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const claimID = req.params.id;
      const requesterID = req.payload._id;
      const { collectionAcknowledged } = req.body ?? {};

      // Validate the claim ID
      if (!mongoose.isValidObjectId(claimID)) {
        throw new HttpError(400, "Invalid claim ID.");
      }

      // Retrieve the claim
      const claim = await Claim.findById(claimID).session(session);

      if (!claim) {
        throw new HttpError(404, "Claim not found.");
      }

      // Verify claim ownership
      if (!claim.requester.equals(requesterID)) {
        throw new HttpError(403, "You cannot reactivate another user's claim.");
      }

      // Retrieve the requester and their private location.
      const requester = await User.findById(requesterID)
        .select("+location")
        .session(session);

      if (!requester) {
        throw new HttpError(401, "Requester no longer exists.");
      }

      // Only withdrawn claims can be reactivated
      if (claim.status !== "withdrawn") {
        throw new HttpError(409, "Only withdrawn claims can be reactivated.");
      }

      // Retrieve the associated listing
      const listing = await Listing.findById(claim.listing)
        .select("+collectionLocation")
        .session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      // Verify that the listing is still accepting requests
      const now = new Date();

      if (
        listing.status !== "available" ||
        listing.requestsOpen !== true ||
        listing.selectedClaim !== null ||
        listing.requestDeadline <= now ||
        listing.collectionDeadline <= now
      ) {
        throw new HttpError(
          409,
          "This listing is no longer accepting requests.",
        );
      }

      // Validate collection acknowledgement
      if (collectionAcknowledged !== true) {
        throw new HttpError(
          400,
          "You must acknowledge the collection requirements.",
        );
      }

      // Ensure the requester has a saved geographical location.
      if (requester.location?.coordinates?.length !== 2) {
        throw new HttpError(
          400,
          "Please set your location before requesting a treasure.",
        );
      }

      // Ensure the listing has a valid collection location.
      if (listing.collectionLocation?.coordinates?.length !== 2) {
        throw new HttpError(
          400,
          "This treasure does not have a valid collection location.",
        );
      }

      // Calculate the distance between the requester and the collection location.
      const distance = calculateDistance(
        requester.location.coordinates,
        listing.collectionLocation.coordinates,
      );

      // Enforce the maximum sharing radius of 5 km.
      if (!Number.isFinite(distance) || distance > 5) {
        throw new HttpError(
          403,
          "This treasure is outside your 5 km sharing radius.",
        );
      }

      // Reactivate the existing claim
      const lockedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          status: "available",
          requestsOpen: true,
          selectedClaim: null,
          requestDeadline: { $gt: new Date() },
          collectionDeadline: { $gt: new Date() },
        },
        { $inc: { __v: 1 } },
        { session, returnDocument: "after" },
      );
      if (!lockedListing)
        throw new HttpError(
          409,
          "This listing is no longer accepting requests.",
        );
      const updatedClaim = await Claim.findOneAndUpdate(
        { _id: claim._id, requester: requesterID, status: "withdrawn" },
        { $set: { status: "pending", confirmationDeadline: null } },
        { session, runValidators: true, returnDocument: "after" },
      );
      if (!updatedClaim)
        throw new HttpError(409, "Only withdrawn claims can be reactivated.");

      return { listing };
    });
    const { listing } = result;
    await createNotification(
      listing.giver,
      listing._id,
      "new_claim",
      `A request for your gift "${listing.title}" has been reactivated.`,
    );

    res.status(200).json({
      message: "Claim reactivated successfully.",
    });
  } catch (error) {
    respondToError(res, error);
  }
};

// PATCH Select a recipient
const selectClaim = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const claimID = req.params.id;
      const giverID = req.payload._id;

      // Validate the claim ID
      if (!mongoose.isValidObjectId(claimID)) {
        throw new HttpError(400, "Invalid claim ID.");
      }

      // Retrieve the claim
      const claim = await Claim.findById(claimID).session(session);

      if (!claim) {
        throw new HttpError(404, "Claim not found.");
      }

      // Retrieve the associated listing
      const listing = await Listing.findById(claim.listing).session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      // Verify listing ownership
      if (!listing.giver.equals(giverID)) {
        throw new HttpError(
          403,
          "Only the listing owner can select a recipient.",
        );
      }

      const now = new Date();

      // Validate eligibility for selection
      if (
        claim.status !== "pending" ||
        listing.status !== "available" ||
        listing.selectedClaim !== null ||
        listing.collectionDeadline <= now
      ) {
        throw new HttpError(409, "This claim cannot be selected.");
      }

      // Calculate the confirmation deadline
      const confirmationDeadline = new Date(
        Math.min(
          now.getTime() + 3 * 60 * 60 * 1000,
          listing.collectionDeadline.getTime(),
        ),
      );

      // Conditionally update the listing
      const updatedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          giver: giverID,
          status: "available",
          selectedClaim: null,
          collectionDeadline: { $gt: new Date() },
        },
        {
          $set: {
            requestsOpen: false,
            selectedClaim: claim._id,
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      // Check whether the listing update succeeded
      if (!updatedListing) {
        throw new HttpError(
          409,
          "This listing is no longer eligible for selection.",
        );
      }

      // Conditionally update the claim
      const updatedClaim = await Claim.findOneAndUpdate(
        {
          _id: claim._id,
          listing: listing._id,
          status: "pending",
        },
        {
          $set: {
            status: "selected",
            confirmationDeadline: confirmationDeadline,
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedClaim)
        throw new HttpError(
          409,
          "This claim is no longer available for selection.",
        );
      return { claim, listing, updatedClaim, updatedListing };
    });
    const { claim, listing, updatedClaim, updatedListing } = result;
    await createNotification(
      claim.requester,
      listing._id,
      "claim_selected",
      `You've been selected to receive "${listing.title}"! Please confirm before your confirmation deadline.`,
    );

    // Return successful response
    res.status(200).json({
      message: "Recipient selected successfully.",
      claimId: updatedClaim._id,
      confirmationDeadline: updatedClaim.confirmationDeadline,
    });
  } catch (error) {
    respondToError(res, error);
  }
};

// PATCH Confirm a selected claim
const confirmClaim = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const claimID = req.params.id;
      const requesterID = req.payload._id;

      // Validate the claim ID
      if (!mongoose.isValidObjectId(claimID)) {
        throw new HttpError(400, "Invalid claim ID.");
      }

      // Retrieve the claim
      const claim = await Claim.findById(claimID).session(session);

      if (!claim) {
        throw new HttpError(404, "Claim not found.");
      }

      // Verify claim ownership
      if (!claim.requester.equals(requesterID)) {
        throw new HttpError(403, "You cannot confirm another user's claim.");
      }

      const now = new Date();

      // Validate claim status and confirmation deadline
      if (
        claim.status !== "selected" ||
        !claim.confirmationDeadline ||
        claim.confirmationDeadline <= now
      ) {
        throw new HttpError(
          409,
          "This claim is no longer eligible for confirmation.",
        );
      }

      // Retrieve the associated listing
      const listing = await Listing.findById(claim.listing).session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      // Validate listing eligibility
      if (
        listing.status !== "available" ||
        !listing.selectedClaim ||
        !listing.selectedClaim.equals(claim._id) ||
        listing.requestsOpen !== false ||
        listing.collectionDeadline <= now
      ) {
        throw new HttpError(
          409,
          "This listing is no longer eligible for confirmation.",
        );
      }

      // Conditionally reserve the listing
      const updatedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          status: "available",
          selectedClaim: claim._id,
          requestsOpen: false,
          collectionDeadline: { $gt: new Date() },
        },
        {
          $set: {
            status: "reserved",
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedListing) {
        throw new HttpError(409, "This listing could not be reserved.");
      }

      // Conditionally confirm the claim
      const updatedClaim = await Claim.findOneAndUpdate(
        {
          _id: claim._id,
          requester: requesterID,
          listing: listing._id,
          status: "selected",
          confirmationDeadline: { $gt: new Date() },
        },
        {
          $set: {
            status: "confirmed",
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedClaim)
        throw new HttpError(409, "This claim could not be confirmed.");
      return { claim, listing, updatedClaim, updatedListing };
    });
    const { claim, listing, updatedClaim, updatedListing } = result;
    await createNotification(
      listing.giver,
      listing._id,
      "claim_confirmed",
      `The recipient has confirmed collection of "${listing.title}".`,
    );

    // Return successful response
    res.status(200).json({
      message: "Claim confirmed successfully.",
      claimId: updatedClaim._id,
      listingId: updatedListing._id,
    });
  } catch (error) {
    respondToError(res, error);
  }
};

// PATCH Decline a selected claim
const declineClaim = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const claimID = req.params.id;
      const requesterID = req.payload._id;

      // Validate the claim ID
      if (!mongoose.isValidObjectId(claimID)) {
        throw new HttpError(400, "Invalid claim ID.");
      }

      // Retrieve the claim
      const claim = await Claim.findById(claimID).session(session);

      if (!claim) {
        throw new HttpError(404, "Claim not found.");
      }

      // Verify claim ownership
      if (!claim.requester.equals(requesterID)) {
        throw new HttpError(403, "You cannot decline another user's claim.");
      }

      // Validate claim status
      if (claim.status !== "selected") {
        throw new HttpError(409, "Only selected claims can be declined.");
      }

      // Retrieve the associated listing
      const listing = await Listing.findById(claim.listing).session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      // Validate listing state
      if (
        listing.status !== "available" ||
        !listing.selectedClaim ||
        !listing.selectedClaim.equals(claim._id) ||
        listing.requestsOpen !== false
      ) {
        throw new HttpError(
          409,
          "This listing is no longer eligible for declining.",
        );
      }

      // Conditionally decline the claim
      const updatedClaim = await Claim.findOneAndUpdate(
        {
          _id: claim._id,
          requester: requesterID,
          listing: listing._id,
          status: "selected",
        },
        {
          $set: {
            status: "declined",
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedClaim) {
        throw new HttpError(409, "This claim could not be declined.");
      }

      // Release the selected claim from the listing
      const updatedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          status: "available",
          selectedClaim: claim._id,
          requestsOpen: false,
        },
        {
          $set: {
            selectedClaim: null,
            requestsOpen: false,
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedListing)
        throw new HttpError(409, "This listing could not be released.");
      return { claim, listing, updatedClaim, updatedListing };
    });
    const { claim, listing, updatedClaim, updatedListing } = result;
    await createNotification(
      listing.giver,
      listing._id,
      "claim_declined",
      `The selected recipient has declined "${listing.title}". You can select another requester.`,
    );

    // Return successful response
    res.status(200).json({
      message: "Claim declined successfully.",
      claimId: updatedClaim._id,
      listingId: updatedListing._id,
    });
  } catch (error) {
    respondToError(res, error);
  }
};

// PATCH Cancel a confirmed claim
const cancelClaim = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const claimID = req.params.id;
      const requesterID = req.payload._id;

      // Validate the claim ID
      if (!mongoose.isValidObjectId(claimID)) {
        throw new HttpError(400, "Invalid claim ID.");
      }

      // Retrieve the claim
      const claim = await Claim.findById(claimID).session(session);

      if (!claim) {
        throw new HttpError(404, "Claim not found.");
      }

      // Verify claim ownership
      if (!claim.requester.equals(requesterID)) {
        throw new HttpError(403, "You cannot cancel another user's claim.");
      }

      // Validate claim status
      if (claim.status !== "confirmed") {
        throw new HttpError(409, "Only confirmed claims can be cancelled.");
      }

      // Retrieve the associated listing
      const listing = await Listing.findById(claim.listing).session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      // Validate listing state
      if (
        listing.status !== "reserved" ||
        !listing.selectedClaim ||
        !listing.selectedClaim.equals(claim._id) ||
        listing.requestsOpen !== false
      ) {
        throw new HttpError(
          409,
          "This listing is no longer eligible for cancellation.",
        );
      }

      // Conditionally cancel the claim
      const updatedClaim = await Claim.findOneAndUpdate(
        {
          _id: claim._id,
          requester: requesterID,
          listing: listing._id,
          status: "confirmed",
        },
        {
          $set: {
            status: "cancelled",
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedClaim) {
        throw new HttpError(409, "This claim could not be cancelled.");
      }

      // Release the reserved listing
      const updatedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          status: "reserved",
          selectedClaim: claim._id,
          requestsOpen: false,
        },
        {
          $set: {
            status: "available",
            selectedClaim: null,
            requestsOpen: false,
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedListing)
        throw new HttpError(409, "This listing could not be released.");
      return { claim, listing, updatedClaim, updatedListing };
    });
    const { claim, listing, updatedClaim, updatedListing } = result;
    await createNotification(
      listing.giver,
      listing._id,
      "claim_cancelled",
      `The recipient has cancelled their collection of "${listing.title}".`,
    );

    // Return successful response
    res.status(200).json({
      message: "Claim cancelled successfully.",
      claimId: updatedClaim._id,
      listingId: updatedListing._id,
    });
  } catch (error) {
    respondToError(res, error);
  }
};

module.exports = {
  createClaim,
  getListingClaims,
  withdrawClaim,
  reactivateClaim,
  selectClaim,
  confirmClaim,
  declineClaim,
  cancelClaim,
};
