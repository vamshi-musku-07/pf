const CRICKET = require("../../assets/play/venue-cricket-nets.png");
const CRICKET_A = require("../../assets/play/venue-cricket-gallery-a.png");
const CRICKET_B = require("../../assets/play/venue-cricket-gallery-b.png");
const ROOFTOP = require("../../assets/play/venue-rooftop-court.png");
const ROOFTOP_B = require("../../assets/play/venue-rooftop-gallery.png");
const PADEL = require("../../assets/play/venue-padel.png");
const PADEL_B = require("../../assets/play/venue-padel-gallery.png");

const AMENITIES = [
  { icon: "water-outline", label: "Washroom" },
  { icon: "wifi-outline", label: "WiFi" },
  { icon: "flashlight-outline", label: "Flood lights" },
  { icon: "car-outline", label: "Parking" },
  { icon: "cafe-outline", label: "Cafeteria" },
  { icon: "people-outline", label: "Seating Lounge" },
];

export const VENUE_POLICIES = [
  { id: "cancel", icon: "cash-outline", title: "Cancellation policy" },
  {
    id: "reschedule",
    icon: "calendar-outline",
    title: "Reschedule policy",
    body: "You can reschedule your booking up to 5 hours before the slot start time.",
  },
  { id: "faq", icon: "help-circle-outline", title: "Frequently asked questions" },
];

export const VENUES = [
  {
    id: "adrik",
    name: "Adrik Cricket Arena",
    distance: "2.6 km",
    area: "Madhapur, Hyderabad",
    address:
      "Cyber Enclave, Plot no 67, behind Cyber Towers, Patrika Nagar, Madhapur, Hyderabad, Telangana 500081",
    rating: "5.0",
    ratings: "11 ratings",
    sports: ["Cricket Nets"],
    image: CRICKET,
    gallery: [CRICKET_A, CRICKET, CRICKET_B],
    amenities: AMENITIES,
    policies: VENUE_POLICIES,
  },
  {
    id: "deccan",
    name: "Deccan Sports Arena",
    distance: "3.1 km",
    area: "Jubilee Hills, Hyderabad",
    address: "Jubilee Hills, Hyderabad, Telangana",
    rating: "5.0",
    ratings: "11 ratings",
    sports: ["Box Cricket", "Turf Football", "Pickleball"],
    image: ROOFTOP,
    gallery: [ROOFTOP, ROOFTOP_B, ROOFTOP],
    amenities: AMENITIES,
    policies: VENUE_POLICIES,
  },
  {
    id: "7padel",
    name: "7Padel | Jubilee Hills",
    distance: "3.3 km",
    area: "Jubilee Hills, Hyderabad",
    address: "Jubilee Hills, Hyderabad, Telangana",
    rating: "5.0",
    ratings: "5 ratings",
    sports: ["Padel"],
    image: PADEL,
    gallery: [PADEL, PADEL_B, PADEL],
    amenities: AMENITIES,
    policies: VENUE_POLICIES,
  },
];
