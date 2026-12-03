const HttpError = require("../utils/httpError.utils");
const {
  runTransaction,
  respondToError,
} = require("../utils/transaction.utils");
const Listing = require("../models/Listing.model");
const User = require("../models/User.model");
const Claim = require("../models/Claim.model");
const mongoose = require("mongoose");
const { uploadImage, deleteImage } = require("../utils/cloudinary.utils");
const { createNotification } = require("../utils/notification.utils");

// POST Create a new listing
const createListing = async (req, res) => {
  const userID = req.payload._id;

  if (!req.file) {
    res.status(400).json({ message: "A listing image is required." });
    return;
  }

  let listingData;

  try {
    listingData = JSON.parse(req.body.listing);
  } catch (error) {
    res.status(400).json({ message: "Invalid listing data." });
    return;
  }

  if (
    !listingData ||
    typeof listingData !== "object" ||
    Array.isArray(listingData)
  ) {
    res.status(400).json({ message: "Invalid listing data." });
    return;
  }

  const {
    title,
    description,
    category,
    quantity,
    neighbourhood,
    collectionLocation,
    requestDeadline,
    collectionDeadline,
    collectionInstructions,
  } = listingData;

  const giver = await User.findById(userID).select("+location");

  if (!giver) {
    res.status(401).json({ message: "User not found with that id." });
    return;
  }

  if (!giver.location) {
    res.status(403).json({ message: "User does not have a location." });
    return;
  }

  if (
    typeof title !== "string" ||
    !title.trim() ||
    typeof description !== "string" ||
    !description.trim() ||
    typeof category !== "string" ||
    !category.trim() ||
    (quantity !== undefined && (!Number.isInteger(quantity) || quantity < 1)) ||
    typeof neighbourhood !== "string" ||
    !neighbourhood.trim() ||
    (collectionInstructions !== undefined &&
      typeof collectionInstructions !== "string")
  ) {
    res.status(400).json({ message: "Invalid listing information." });
    return;
  }

  if (
    !collectionLocation ||
    collectionLocation.type !== "Point" ||
    !Array.isArray(collectionLocation.coordinates) ||
    collectionLocation.coordinates.length !== 2 ||
    !Number.isFinite(collectionLocation.coordinates[0]) ||
    !Number.isFinite(collectionLocation.coordinates[1]) ||
    collectionLocation.coordinates[0] > 180 ||
    collectionLocation.coordinates[0] < -180 ||
    collectionLocation.coordinates[1] > 90 ||
    collectionLocation.coordinates[1] < -90
  ) {
    res.status(400).json({ message: "Invalid location coordinates." });
    return;
  }

  const requestDate = new Date(requestDeadline);
  const collectionDate = new Date(collectionDeadline);
  const now = new Date();

  if (
    typeof requestDeadline !== "string" ||
    typeof collectionDeadline !== "string" ||
    Number.isNaN(requestDate.getTime()) ||
    Number.isNaN(collectionDate.getTime()) ||
    requestDate <= now ||
    collectionDate <= requestDate
  ) {
    res
      .status(400)
      .json({ message: "Invalid request or collection deadline." });
    return;
  }

  let uploadResult;

  try {
    // Upload the image to Cloudinary.
    uploadResult = await uploadImage(req.file.buffer);

    // Create the listing in MongoDB.
    const newListing = await Listing.create({
      giver: userID,
      title: title,
      description: description,
      category: category,
      quantity: quantity,
      imageUrl: uploadResult.secure_url,
      imagePublicId: uploadResult.public_id,
      neighbourhood: neighbourhood,
      collectionLocation: collectionLocation,
      collectionInstructions: collectionInstructions,
      requestDeadline: requestDate,
      collectionDeadline: collectionDate,
    });

    res.status(201).json({
      message: "Listing created successfully.",
      listingId: newListing._id,
    });
  } catch (error) {
    // Remove the uploaded image if listing creation definitively failed.
    if (
      uploadResult &&
      (error.name === "ValidationError" || error.code === 11000)
    ) {
      try {
        await deleteImage(uploadResult.public_id);
      } catch (cleanupError) {
        console.error("New image cleanup failed:", cleanupError);
      }
    }

    respondToError(res, error);
  }
};

// GET Retrieve and filter available listings
const getListings = async (req, res) => {
  const { category, radiusKm = 2 } = req.query;
  const requesterID = req.payload._id;

  // Retrieve the authenticated user and their private location.
  const requester = await User.findById(requesterID).select("+location");

  if (!requester) {
    res.status(401).json({ message: "Requester no longer exists." });
    return;
  }

  // Ensure the requester has a saved geographical location.
  if (requester.location?.coordinates?.length !== 2) {
    res.status(400).json({
      message: "Please set your location before exploring treasures.",
    });
    return;
  }

  // Retrieve coordinates from the user's saved GeoJSON location.
  const [longitude, latitude] = requester.location.coordinates;

  const radius = Number(radiusKm);

  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude > 180 ||
    longitude < -180 ||
    latitude > 90 ||
    latitude < -90
  ) {
    res.status(400).json({ message: "Invalid coordinates." });
    return;
  }

  const allowedRadii = [1, 2, 3, 5];

  if (
    (typeof radiusKm !== "string" && radiusKm !== 2) ||
    !allowedRadii.includes(radius)
  ) {
    res.status(400).json({
      message: "Invalid radius. Allowed distances are 1, 2, 3 and 5 km.",
    });
    return;
  }

  const filter = {
    status: "available",
    requestsOpen: true,
    requestDeadline: { $gt: new Date() },
    collectionDeadline: { $gt: new Date() },
    selectedClaim: null,
    collectionLocation: {
      $near: {
        $geometry: {
          type: "Point",
          coordinates: [longitude, latitude],
        },
        $maxDistance: radius * 1000,
      },
    },
  };

  const allowedCategories = Listing.schema.path("category").enumValues;

  if (category !== undefined) {
    if (typeof category !== "string" || !allowedCategories.includes(category)) {
      res.status(400).json({ message: "Invalid category." });
      return;
    }

    filter.category = category;
  }

  const listings = await Listing.find(filter)
    .select(
      "title description category quantity imageUrl neighbourhood status requestsOpen requestDeadline collectionDeadline createdAt giver",
    )
    .populate("giver", "displayName neighbourhood");

  res.status(200).json(listings);
};

// // GET Retrieve individual listing details
const getListingDetails = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ message: "Invalid listing ID" });
    return;
  }
  const listingDetails = await Listing.findById(id)
    .select(
      "title description category quantity imageUrl neighbourhood status requestsOpen requestDeadline collectionDeadline createdAt giver",
    )
    .populate("giver", "displayName neighbourhood");

  if (!listingDetails) {
    res.status(404).json({ message: "Listing not found." });
    return;
  }
  res.status(200).json(listingDetails);
};

// PATCH Update listing information
// Validate twice: before upload, then inside the transaction against current data.
const prepareListingEdit = async (req, session = null) => {
  const userID = req.payload._id;
  const listingID = req.params.id;

  // Validate listing ID
  if (!mongoose.isValidObjectId(listingID)) {
    throw new HttpError(400, "Invalid listing ID.");
  }

  // Retrieve listing, including the private image public ID
  let listingDetails = await Listing.findById(listingID)
    .select("+imagePublicId")
    .session(session ?? null);

  if (!listingDetails) {
    throw new HttpError(404, "Listing not found.");
  }

  // Verify ownership
  if (!listingDetails.giver.equals(userID)) {
    throw new HttpError(403, "Listing does not belong to user.");
  }

  // Verify listing status and recipient selection
  if (
    listingDetails.status !== "available" ||
    listingDetails.selectedClaim !== null ||
    listingDetails.collectionDeadline <= new Date()
  ) {
    throw new HttpError(409, "This listing is no longer eligible for editing.");
  }

  // Support both multipart form-data and raw JSON
  let listingData;

  if (req.is("multipart/form-data")) {
    try {
      listingData =
        req.body.listing !== undefined ? JSON.parse(req.body.listing) : {};
    } catch (error) {
      throw new HttpError(400, "Invalid listing data.");
    }
  } else {
    listingData = req.body ?? {};
  }

  // Validate the listing data object
  if (
    !listingData ||
    typeof listingData !== "object" ||
    Array.isArray(listingData)
  ) {
    throw new HttpError(400, "Invalid listing data.");
  }

  // Check whether anyone has ever requested this listing
  if (session) {
    const lock = await Listing.updateOne(
      {
        _id: listingID,
        giver: userID,
        status: "available",
        selectedClaim: null,
        collectionDeadline: { $gt: new Date() },
      },
      { $inc: { __v: 1 } },
      { session },
    );
    if (!lock.matchedCount)
      throw new HttpError(
        409,
        "This listing is no longer eligible for editing.",
      );
    listingDetails = await Listing.findById(listingID)
      .select("+imagePublicId")
      .session(session);
  }
  const hasClaims = await Claim.exists({ listing: listingID }).session(
    session ?? null,
  );

  if (hasClaims)
    throw new HttpError(
      409,
      "This listing has received requests and can no longer be edited.",
    );

  // Define editable fields based on claim history
  const allowedFields = [
    "title",
    "description",
    "category",
    "quantity",
    "neighbourhood",
    "collectionLocation",
    "collectionInstructions",
    "requestDeadline",
    "collectionDeadline",
  ];

  // Identify fields that cannot be edited
  const forbiddenFields = Object.keys(listingData).filter(
    (field) => !allowedFields.includes(field),
  );

  // Reject attempts to modify restricted fields
  if (forbiddenFields.length > 0) {
    const error = new HttpError(400, "One or more fields cannot be edited.");
    error.forbiddenFields = forbiddenFields;
    throw error;
  }

  // Construct the permitted updates
  const updatedDetails = {};

  for (const field of allowedFields) {
    if (listingData[field] !== undefined) {
      updatedDetails[field] = listingData[field];
    }
  }

  // Allow image-only updates
  if (Object.keys(updatedDetails).length === 0 && !req.file) {
    throw new HttpError(400, "No fields to update.");
  }

  // Apply listing changes
  listingDetails.set(updatedDetails);

  // Validate updated deadlines
  if (
    updatedDetails.requestDeadline !== undefined ||
    updatedDetails.collectionDeadline !== undefined
  ) {
    if (listingDetails.requestDeadline <= new Date()) {
      throw new HttpError(400, "Request deadline must be in the future.");
    }

    if (listingDetails.collectionDeadline <= listingDetails.requestDeadline) {
      throw new HttpError(
        400,
        "Collection deadline must be after the request deadline.",
      );
    }
  }

  // Validate the document before uploading a new image
  await listingDetails.validate();

  return listingDetails;
};

const updateListing = async (req, res) => {
  let uploadResult;
  let committed = false;
  try {
    await prepareListingEdit(req);
    if (req.file) uploadResult = await uploadImage(req.file.buffer);
    const oldImagePublicId = await runTransaction(async (session) => {
      const listing = await prepareListingEdit(req, session);
      const oldId = listing.imagePublicId;
      if (uploadResult)
        listing.set({
          imageUrl: uploadResult.secure_url,
          imagePublicId: uploadResult.public_id,
        });
      await listing.save({ session });
      return oldId;
    });
    committed = true;
    if (
      uploadResult &&
      oldImagePublicId &&
      oldImagePublicId !== uploadResult.public_id
    ) {
      try {
        await deleteImage(oldImagePublicId);
      } catch (error) {
        console.error("Old image cleanup failed:", error);
      }
    }
    res.status(200).json({ message: "Listing updated successfully." });
  } catch (error) {
    // On ambiguous commit or connectivity errors, retain the upload for reconciliation.
    if (
      uploadResult &&
      !committed &&
      (error instanceof HttpError || error.name === "ValidationError")
    ) {
      try {
        await deleteImage(uploadResult.public_id);
      } catch (cleanupError) {
        console.error("New image cleanup failed:", cleanupError);
      }
    }
    respondToError(res, error);
  }
};

// DELETE Cancel a listing
const deleteListing = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const userID = req.payload._id;
      const listingID = req.params.id;

      if (!mongoose.isValidObjectId(listingID)) {
        throw new HttpError(400, "Invalid listing ID.");
      }

      const listingDetails = await Listing.findById(listingID).session(session);

      if (!listingDetails) {
        throw new HttpError(404, "Listing not found.");
      }

      if (!listingDetails.giver.equals(userID)) {
        throw new HttpError(403, "Listing does not belong to user.");
      }

      // Prevent cancellation if a recipient has been selected
      if (
        listingDetails.status !== "available" ||
        listingDetails.selectedClaim !== null
      ) {
        throw new HttpError(
          409,
          "This listing is not eligible for cancellation.",
        );
      }

      const updatedListing = await Listing.findOneAndUpdate(
        {
          _id: listingID,
          giver: userID,
          status: "available",
          selectedClaim: null,
        },
        { $set: { status: "cancelled", requestsOpen: false } },
        { session, runValidators: true, returnDocument: "after" },
      );
      if (!updatedListing)
        throw new HttpError(
          409,
          "This listing is not eligible for cancellation.",
        );
      const filter = { listing: listingID, status: "pending" };
      const pendingClaims = await Claim.find(filter)
        .select("requester")
        .session(session);
      await Claim.updateMany(
        filter,
        { $set: { status: "cancelled" } },
        { session, runValidators: true },
      );
      return { listingDetails, pendingClaims };
    });
    const { listingDetails, pendingClaims } = result;
    // Notify affected requesters
    for (const claim of pendingClaims) {
      await createNotification(
        claim.requester,
        listingDetails._id,
        "listing_cancelled",
        `Unfortunately, the gift "${listingDetails.title}" is no longer available.`,
      );
    }

    res.status(200).json({
      message: "Listing cancelled successfully.",
    });
  } catch (error) {
    respondToError(res, error);
  }
};

// PATCH Reopen a listing for new requests
const reopenListing = async (req, res) => {
  const listingID = req.params.id;
  const giverID = req.payload._id;

  // Validate the listing ID
  if (!mongoose.isValidObjectId(listingID)) {
    res.status(400).json({
      message: "Invalid listing ID.",
    });
    return;
  }

  // Retrieve the listing
  const listing = await Listing.findById(listingID);

  if (!listing) {
    res.status(404).json({
      message: "Listing not found.",
    });
    return;
  }

  // Verify listing ownership
  if (!listing.giver.equals(giverID)) {
    res.status(403).json({
      message: "Only the listing owner can reopen this listing.",
    });
    return;
  }

  const now = new Date();

  // Validate listing eligibility
  if (
    listing.status !== "available" ||
    listing.selectedClaim !== null ||
    listing.requestsOpen !== false ||
    listing.requestDeadline <= now ||
    listing.collectionDeadline <= now
  ) {
    res.status(409).json({
      message: "This listing is not eligible for reopening.",
    });
    return;
  }

  const updateTime = new Date();

  // Conditionally reopen the listing
  const updatedListing = await Listing.findOneAndUpdate(
    {
      _id: listingID,
      giver: giverID,
      status: "available",
      selectedClaim: null,
      requestsOpen: false,
      requestDeadline: { $gt: updateTime },
      collectionDeadline: { $gt: updateTime },
    },
    {
      $set: {
        requestsOpen: true,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  // Check whether the update succeeded
  if (!updatedListing) {
    res.status(409).json({
      message: "This listing could not be reopened.",
    });
    return;
  }

  // Return successful response
  res.status(200).json({
    message: "Listing reopened successfully.",
    listingId: updatedListing._id,
  });
};

// GET Private collection details
const getCollectionDetails = async (req, res) => {
  const listingID = req.params.id;
  const userID = req.payload._id;

  // Prevent caching of private collection information
  res.set("Cache-Control", "no-store");

  // Validate the listing ID
  if (!mongoose.isValidObjectId(listingID)) {
    res.status(400).json({
      message: "Invalid listing ID.",
    });
    return;
  }

  // Retrieve the listing, including private collection fields
  const listing = await Listing.findById(listingID).select(
    "+collectionLocation +collectionInstructions",
  );

  if (!listing) {
    res.status(404).json({
      message: "Listing not found.",
    });
    return;
  }

  // Check whether the authenticated user is the giver
  const isGiver = listing.giver.equals(userID);

  // If the user is not the giver, verify recipient eligibility
  if (!isGiver) {
    const now = new Date();

    // Validate listing state
    if (
      listing.status !== "reserved" ||
      !listing.selectedClaim ||
      listing.collectionDeadline <= now
    ) {
      res.status(403).json({
        message: "You do not have access to collection details.",
      });
      return;
    }

    // Verify that the user is the confirmed recipient
    const confirmedClaim = await Claim.findOne({
      _id: listing.selectedClaim,
      listing: listing._id,
      requester: userID,
      status: "confirmed",
    });

    if (!confirmedClaim) {
      res.status(403).json({
        message: "You do not have access to collection details.",
      });
      return;
    }
  }

  // Return only the necessary collection information
  res.status(200).json({
    listingId: listing._id,
    neighbourhood: listing.neighbourhood,
    collectionLocation: listing.collectionLocation,
    collectionInstructions: listing.collectionInstructions,
    collectionDeadline: listing.collectionDeadline,
  });
};

// PATCH Mark a gift as successfully collected
const completeListing = async (req, res) => {
  try {
    const result = await runTransaction(async (session) => {
      const listingID = req.params.id;
      const giverID = req.payload._id;

      // Validate the listing ID
      if (!mongoose.isValidObjectId(listingID)) {
        throw new HttpError(400, "Invalid listing ID.");
      }

      // Retrieve the listing
      const listing = await Listing.findById(listingID).session(session);

      if (!listing) {
        throw new HttpError(404, "Listing not found.");
      }

      // Verify listing ownership
      if (!listing.giver.equals(giverID)) {
        throw new HttpError(
          403,
          "Only the listing owner can complete this gift.",
        );
      }

      // Validate listing state
      if (
        listing.status !== "reserved" ||
        !listing.selectedClaim ||
        listing.requestsOpen !== false
      ) {
        throw new HttpError(
          409,
          "This listing is not eligible for completion.",
        );
      }

      // Retrieve and validate the confirmed claim
      const selectedClaim = await Claim.findOne({
        _id: listing.selectedClaim,
        listing: listing._id,
        status: "confirmed",
      }).session(session);

      if (!selectedClaim) {
        throw new HttpError(
          409,
          "No confirmed claim was found for this listing.",
        );
      }

      // Conditionally complete the listing
      const updatedListing = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          giver: giverID,
          status: "reserved",
          selectedClaim: selectedClaim._id,
          requestsOpen: false,
        },
        {
          $set: {
            status: "completed",
            requestsOpen: false,
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session,
        },
      );

      if (!updatedListing) {
        throw new HttpError(409, "This listing could not be completed.");
      }

      // Conditionally complete the recipient's claim
      const updatedClaim = await Claim.findOneAndUpdate(
        {
          _id: selectedClaim._id,
          listing: listing._id,
          status: "confirmed",
        },
        {
          $set: {
            status: "completed",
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
          "The recipient's claim could not be completed.",
        );
      const filter = {
        listing: listing._id,
        _id: { $ne: selectedClaim._id },
        status: "pending",
      };
      const pendingClaims = await Claim.find(filter)
        .select("requester")
        .session(session);
      const closedClaims = await Claim.updateMany(
        filter,
        { $set: { status: "not_selected" } },
        { session, runValidators: true },
      );
      return {
        listing,
        selectedClaim,
        updatedListing,
        updatedClaim,
        pendingClaims,
        closedClaims,
      };
    });
    const {
      listing,
      selectedClaim,
      updatedListing,
      updatedClaim,
      pendingClaims,
      closedClaims,
    } = result;
    await createNotification(
      selectedClaim.requester,
      listing._id,
      "gift_completed",
      `Your collection of "${listing.title}" is complete. Thank you for being part of RePlace!`,
    );
    for (const claim of pendingClaims) {
      await createNotification(
        claim.requester,
        listing._id,
        "claim_not_selected",
        `The gift "${listing.title}" has been collected by another community member. Thank you for your interest!`,
      );
    }
    res.status(200).json({
      message: "Gift completed successfully.",
      listingId: updatedListing._id,
      claimId: updatedClaim._id,
      closedClaims: closedClaims.modifiedCount,
      pendingClaimsCleanupRequired: false,
    });
  } catch (error) {
    respondToError(res, error);
  }
};

module.exports = {
  createListing,
  getListings,
  getListingDetails,
  updateListing,
  deleteListing,
  reopenListing,
  getCollectionDetails,
  completeListing,
};
