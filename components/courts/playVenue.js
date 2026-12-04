import { VENUE_POLICIES } from "./venueDetails";
import { playImageUrl } from "./courtsApi";

const LIVE_IMAGE = require("../../assets/play/venue-rooftop-court.png");

const AMENITY_ICONS = {
  Washroom: "water-outline",
  Washrooms: "water-outline",
  "Drinking water": "pint-outline",
  Shower: "rainy-outline",
  "Changing room": "shirt-outline",
  "Equipment (Free)": "football-outline",
  "Equipment (Paid)": "football-outline",
  "Beverages (Free)": "cafe-outline",
  "Beverages (Paid)": "cafe-outline",
  AC: "snow-outline",
  "First aid": "medkit-outline",
  "Sound system": "musical-notes-outline",
  "Flood lights": "flashlight-outline",
  Cafeteria: "cafe-outline",
  WiFi: "wifi-outline",
  Parking: "car-outline",
  "Seating Lounge": "people-outline",
};

export function presentLiveVenue(venue) {
  const coverSource = venue.hero?.length ? venue.hero : (venue.gallery || []).slice(0, 1);
  const heroUrls = [...new Set(coverSource.map((url) => playImageUrl(url, "detail")).filter(Boolean))];
  const photos = heroUrls.map((uri) => ({ uri }));
  const cardUrl = heroUrls[0] ? playImageUrl(heroUrls[0], "card") : "";
  const galleryUrls = (venue.hero?.length ? venue.gallery || [] : (venue.gallery || []).slice(1))
    .map((url) => playImageUrl(url, "detail"))
    .filter(Boolean);
  const gallery = (galleryUrls.length ? galleryUrls : heroUrls).map((uri) => ({ uri }));
  const amenities = (venue.amenities || []).map((label) =>
    typeof label === "string"
      ? { label, icon: AMENITY_ICONS[label] || "checkmark-circle-outline" }
      : label
  );
  const address = [venue.address, venue.area, venue.city, venue.state, venue.pincode]
    .filter(Boolean)
    .join(", ");
  return {
    ...venue,
    live: true,
    distance: venue.area || venue.city || "",
    area: venue.city || venue.area || "",
    address: address || venue.city || "",
    rating: venue.rating || "New",
    ratings: venue.ratings || "New",
    sports: venue.sports?.length ? venue.sports : ["Football"],
    image: cardUrl ? { uri: cardUrl } : photos[0] || LIVE_IMAGE,
    photos: photos.length ? photos : [LIVE_IMAGE],
    gallery,
    amenities,
    policies: venue.policies?.length ? venue.policies : VENUE_POLICIES,
  };
}
