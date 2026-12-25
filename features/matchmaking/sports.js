const equipment = {
  Badminton: require("../../assets/matchmaking/badminton.webp"),
  Cricket: require("../../assets/matchmaking/cricket.webp"),
  Football: require("../../assets/matchmaking/football.webp"),
  Basketball: require("../../assets/matchmaking/basketball.webp"),
  Tennis: require("../../assets/matchmaking/tennis.webp"),
  Pickleball: require("../../assets/matchmaking/pickleball.webp"),
  Volleyball: require("../../assets/matchmaking/volleyball.webp"),
};

/** @type {Array<[string,string[],string[],string]>} */
const templates = [
  [
    "Badminton",
    ["Singles", "Doubles"],
    ["Net specialist", "Counterattacker", "Power smasher"],
    "21–18, 21–16",
  ],
  ["Cricket", ["Box cricket", "T10", "T20"], ["All-rounder", "Opener", "Leg spinner"], "82/3 – 79/5"],
  ["Football", ["5 a side", "7 a side", "11 a side"], ["Winger", "Midfielder", "Goalkeeper"], "3–1"],
  ["Basketball", ["1 on 1", "3 on 3", "5 on 5"], ["Point guard", "Forward", "Center"], "42–39"],
  ["Tennis", ["Singles", "Doubles"], ["Baseliner", "Serve and volley", "All court"], "6–4, 6–3"],
  [
    "Pickleball",
    ["Singles", "Doubles"],
    ["Dink specialist", "Aggressive driver", "All court"],
    "11–8, 11–7",
  ],
  ["Volleyball", ["6 a side", "Beach doubles"], ["Setter", "Outside hitter", "Libero"], "25–22, 25–17"],
];

export const sports = templates.map(([name, formats, styles, score], index) => ({
  name,
  formats,
  styles,
  score,
  index,
  image: equipment[name],
}));

export const types = ["Casual", "Ranked", "Practice"];
export const areas = [
  { name: "Madhapur", latitude: 17.4484, longitude: 78.3915 },
  { name: "Kondapur", latitude: 17.4615, longitude: 78.3592 },
  { name: "Gachibowli", latitude: 17.4401, longitude: 78.3489 },
  { name: "Jubilee Hills", latitude: 17.431, longitude: 78.41 },
];
export const distance = (a, b) =>
  Math.max(
    0.1,
    Math.round(10 * Math.hypot(111 * (a.latitude - b.latitude), 106 * (a.longitude - b.longitude))) / 10,
  );
export function offset(area, km, angle) {
  return {
    latitude: area.latitude + (km * Math.cos(angle)) / 111,
    longitude: area.longitude + (km * Math.sin(angle)) / 106,
  };
}

export const defaults = (sport) => ({
  radius: 5,
  rating: 300,
  type: "Casual",
  format: sport.formats[0],
  day: "Today",
  period: "Evening",
  budget: 300,
  now: false,
  verified: false,
  reliability: 0,
});
