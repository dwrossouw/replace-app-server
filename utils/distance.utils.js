// Convert geographical coordinates from degrees to radians.
const toRadians = (degrees) => {
  return degrees * (Math.PI / 180);
};

// Calculate the geographical distance between two GeoJSON points in kilometres.
const calculateDistance = (coordinatesA, coordinatesB) => {
  const EARTH_RADIUS_KM = 6371;

  // GeoJSON stores coordinates in [longitude, latitude] order.
  const [longitudeA, latitudeA] = coordinatesA;
  const [longitudeB, latitudeB] = coordinatesB;

  // Calculate the differences in latitude and longitude in radians.
  const deltaLatitude = toRadians(latitudeB - latitudeA);
  const deltaLongitude = toRadians(longitudeB - longitudeA);

  // Convert both latitudes to radians.
  const latitudeARadians = toRadians(latitudeA);
  const latitudeBRadians = toRadians(latitudeB);

  // Apply the Haversine formula.
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(latitudeARadians) *
      Math.cos(latitudeBRadians) *
      Math.sin(deltaLongitude / 2) ** 2;

  // Prevent floating-point rounding errors.
  const clampedA = Math.min(1, Math.max(0, a));

  // Calculate the angular distance between the two points.
  const c = 2 * Math.atan2(
    Math.sqrt(clampedA),
    Math.sqrt(1 - clampedA)
  );

  // Return the geographical distance in kilometres.
  return EARTH_RADIUS_KM * c;
};

module.exports = { calculateDistance };