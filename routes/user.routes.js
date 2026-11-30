const router = require("express").Router();
const { verifyToken } = require("../middlewares/auth.middlewares");
const {updateLocation, getMyListings, getMyClaims, getMyProfile, getPublicProfile} = require("../controllers/user.controller");

router.get("/me", verifyToken, getMyProfile);
router.patch("/me/location", verifyToken, updateLocation);
router.get("/me/listings", verifyToken, getMyListings);
router.get("/me/claims", verifyToken, getMyClaims);
router.get("/:id", getPublicProfile);
  
module.exports = router;
