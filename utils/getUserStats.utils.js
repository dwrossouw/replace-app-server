const Listing = require("../models/Listing.model");
const Claim = require("../models/Claim.model");

const getUserStats = async (userID) => {
  const [treasuresShared, treasuresReceived] = await Promise.all([
    Listing.countDocuments({
      giver: userID,
      status: "completed",
    }),

    Claim.countDocuments({
      requester: userID,
      status: "completed",
    }),
  ]);

  return {
    treasuresShared,
    treasuresReceived,
  };
};

module.exports = { getUserStats };
