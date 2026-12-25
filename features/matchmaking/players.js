import { areas, distance, offset, types } from "./sports";

const photos = [
  require("../../assets/matchmaking/0.jpg"),
  require("../../assets/matchmaking/1.jpg"),
  require("../../assets/matchmaking/2.jpg"),
  require("../../assets/matchmaking/3.jpg"),
  require("../../assets/matchmaking/4.jpg"),
  require("../../assets/matchmaking/5.jpg"),
  require("../../assets/matchmaking/6.jpg"),
  require("../../assets/matchmaking/7.jpg"),
  require("../../assets/matchmaking/8.jpg"),
  require("../../assets/matchmaking/9.jpg"),
  require("../../assets/matchmaking/10.jpg"),
  require("../../assets/matchmaking/11.jpg"),
  require("../../assets/matchmaking/12.jpg"),
  require("../../assets/matchmaking/13.jpg"),
  require("../../assets/matchmaking/14.jpg"),
  require("../../assets/matchmaking/15.jpg"),
];

export const me = {
  id: 0,
  name: "Vamshi Reddy",
  photo: photos[0],
  rating: 1742,
  division: "Diamond III",
  matches: 84,
  winRate: 68,
  streak: 7,
  skill: "Advanced",
  area: areas[0],
  sports: ["Badminton", "Cricket", "Football"],
};

// Name, base rating, distance, games, wins, attendance percentage.
/** @type {Array<[string,number,number,number,number,number]>} */
const roster = [
  ["Rahul Sharma", 1765, 1.2, 86, 61, 98],
  ["Arjun Reddy", 1721, 2.4, 54, 33, 96],
  ["Karthik Rao", 1589, 3.1, 102, 66, 94],
  ["Ananya Reddy", 1704, 1.7, 98, 61, 99],
  ["Rohit Kumar", 1813, 3.8, 116, 77, 97],
  ["Sneha Varma", 1692, 4.6, 52, 29, 92],
  ["Aditya Sharma", 1641, 2.1, 67, 37, 90],
  ["Priya Nair", 1770, 5.3, 123, 79, 99],
  ["Naveen Krishna", 1826, 6.9, 112, 72, 95],
  ["Rohan Mehta", 1510, 3.7, 45, 23, 88],
  ["Kavya Rao", 1752, 3.6, 78, 51, 97],
  ["Akash Patel", 1673, 4.1, 83, 45, 93],
  ["Mira Thomas", 1897, 7.3, 149, 92, 98],
  ["Sameer Sen", 1447, 8.9, 42, 18, 86],
  ["Kabir Roy", 1700, 4.9, 71, 39, 95],
];

function availability(seed) {
  const [hour, minutes] = [
    [18, 0],
    [19, 0],
    [20, 0],
    [19, 30],
    [8, 0],
    [15, 0],
  ][seed % 6];
  return {
    hour,
    minutes,
    now: seed % 2 === 0,
    day: seed % 5 === 4 ? "Tomorrow" : "Today",
    period: ["Evening", "Evening", "Evening", "Evening", "Morning", "Afternoon"][seed % 6],
    time: ["6 PM", "7 PM", "8 PM", "7:30 PM", "8 AM", "3 PM"][seed % 6],
  };
}

export function getPlayerProfile(sport, area, id) {
  if (!id) return me;
  const [name, base, km, total, won, reliability] = roster[id - 1];
  const seed = (id - 1 + sport.index * 5) % roster.length;
  const rating = base + (sport.index ? ((seed * 29) % 161) - 80 : 0);
  const point = offset(areas[0], km, id * 2.4 + sport.index * 0.61);
  const away = distance(area, point);
  const matches = total + sport.index * 3;
  const wins = won + sport.index * 2;
  const slot = availability(seed);
  const streak = [5, 2, 0, 3, 1, 0][seed % 6];
  return {
    id,
    name,
    rating,
    photo: photos[id],
    reliability,
    matches,
    wins,
    away,
    point,
    slot,
    streak,
    area: areas.reduce((best, a) => (distance(point, a) < distance(point, best) ? a : best)),
    division:
      rating >= 1850
        ? "Diamond I"
        : rating >= 1750
          ? "Diamond II"
          : rating >= 1650
            ? "Diamond III"
            : rating >= 1550
              ? "Platinum I"
              : "Platinum II",
    winRate: Math.round((100 * wins) / matches),
    compatible: Math.max(
      50,
      Math.round(100 - Math.abs(rating - me.rating) / 18 - away * 1.25 - (slot.now ? 0 : 2)),
    ),
    label: slot.now ? "Available now" : (slot.day === "Today" ? "Today, " : "Tomorrow, ") + slot.time,
    style: sport.styles[seed % 3],
    court: seed % 3,
    verified: seed % 4 !== 2,
    format: sport.formats[seed % sport.formats.length],
    formats: seed % 5 === 4 ? sport.formats.slice(1) : sport.formats,
    types: types.filter((t) => t === "Casual" || (t === "Ranked" ? seed % 3 !== 2 : seed % 2 === 1)),
    cost: [200, 150, 250, 200, 350, 100][seed % 6],
    record: seed % 3 === 1 ? [2, 1] : null,
    form: ["WWWWW", "WLLWW", "WLWWL", "WLWWW", "LLWLW", "WWLWL"][seed % 6],
  };
}

/** @param {import("./types").Sport} sport
 * @param {import("./types").Area} area
 * @param {import("./types").Filters} f */
export function recommendations(sport, area, f, nearby = false) {
  return roster
    .map((_, i) => getPlayerProfile(sport, area, i + 1))
    .filter(
      (p) =>
        p.away <= f.radius &&
        Math.abs(me.rating - p.rating) <= f.rating &&
        p.cost <= f.budget &&
        p.reliability >= f.reliability &&
        (!f.verified || p.verified) &&
        p.formats.includes(f.format) &&
        p.types.includes(f.type) &&
        (f.now
          ? p.slot.now
          : (f.day === "Any" || p.slot.day === f.day) &&
            (f.period === "Any" || p.slot.period === f.period)),
    )
    .sort((a, b) => (nearby ? a.away - b.away : b.compatible - a.compatible));
}
