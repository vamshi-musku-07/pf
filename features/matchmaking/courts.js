import { areas, offset, distance } from "./sports";
const photos = [
  require("../../assets/matchmaking/court-0.jpg"),
  require("../../assets/matchmaking/court-1.jpg"),
  require("../../assets/matchmaking/court-2.jpg"),
  require("../../assets/play/venue-cricket-gallery-a.png"),
  require("../../assets/play/venue-cricket-nets.png"),
  require("../../assets/play/venue-cricket-gallery-b.png"),
  require("../../assets/matchmaking/court-12.jpg"),
  require("../../assets/matchmaking/court-14.jpg"),
  require("../../assets/matchmaking/court-13.jpg"),
  require("../../assets/matchmaking/court-3.jpg"),
  require("../../assets/matchmaking/court-5.jpg"),
  require("../../assets/matchmaking/court-4.jpg"),
  require("../../assets/matchmaking/court-9.jpg"),
  require("../../assets/matchmaking/court-10.jpg"),
  require("../../assets/matchmaking/court-11.jpg"),
  require("../../assets/play/venue-padel.png"),
  require("../../assets/play/venue-rooftop-court.png"),
  require("../../assets/play/venue-padel-gallery.png"),
  require("../../assets/matchmaking/court-7.jpg"),
  require("../../assets/matchmaking/court-6.jpg"),
  require("../../assets/matchmaking/court-8.jpg"),
];
export function venues(sport, area, opponent) {
  return ["Sports Arena", "Playfields", "Racquet & Turf Club"].map((suffix, id) => {
    const zone = areas[(areas.indexOf(area) + id) % areas.length];
    const point = offset(zone, [1.2, 1.7, 0.9][id], 1.2 + id);
    return {
      id,
      name: zone.name + " " + suffix,
      rating: [4.8, 4.6, 4.7][id],
      point,
      away: distance(point, area),
      other: opponent && distance(point, opponent.point),
      price: [400, 500, 300][id] + (sport.index === 1 || sport.index === 2 ? 400 : 0),
      photo: photos[sport.index * 3 + id],
    };
  });
}
