import { areas, sports } from "./sports";
import { venues } from "./courts";

export const clock = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export function dayName(ms) {
  const day = new Date(ms).toDateString();
  if (day === new Date().toDateString()) return "Today";
  if (day === new Date(Date.now() + 86400000).toDateString()) return "Tomorrow";
  return new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
export const when = (ms) => dayName(ms) + ", " + clock(ms);
export function nextSlot(days = 0, hour = 19, minutes = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minutes, 0, 0);
  if (days === 0 && d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function seedGames() {
  return sports.flatMap((sport) =>
    venues(sport, areas[0]).map((venue, i) => {
      const capacity = [4, 12, 14, 6, 4, 4, 12][sport.index];
      const count = capacity - [1, 4, 2, 2, 1, 2, 3][sport.index] - (i === 1 ? 1 : 0);
      return {
        id: sport.name + i,
        sport: sport.name,
        venue,
        capacity,
        duration: 60,
        format: sport.formats[sport.index === 1 || sport.index === 6 ? 0 : 1],
        at: nextSlot(i, [19, 8, 17][i], i === 2 ? 30 : 0),
        cost: [150, 200, 180, 120, 200, 150, 180][sport.index] + i * 30,
        level: ["Intermediate", "All levels", "Advanced"][i],
        visibility: "Public",
        members: Array.from({ length: count }, (_, n) => 1 + ((n + i * 4) % 15)),
      };
    }),
  );
}

export const statuses = ["Received", "Sent", "Accepted", "Completed"];
export function seedChallenges() {
  return sports.flatMap((sport) =>
    statuses.map((status, i) => ({
      id: sport.name + i,
      status,
      sport: sport.name,
      opponent: [7, 10, 12, 13][i],
      type: ["Casual", "Ranked", "Practice", "Ranked"][i],
      format: sport.formats[0],
      at: nextSlot(i === 3 ? -3 : i),
      duration: 60,
      venue: venues(sport, areas[0])[i % 3],
      split: "50 / 50",
      booking: i > 1 ? "Confirmed" : "Proposed",
      chats: [],
      score: i === 3 ? sport.score : null,
    })),
  );
}

export const contribution = (m) => {
  if (!m.venue?.price) return 0;
  const total = (m.venue.price * m.duration) / 60;
  return m.split === "I pay" ? total : m.split === "Opponent pays" ? 0 : total / 2;
};
