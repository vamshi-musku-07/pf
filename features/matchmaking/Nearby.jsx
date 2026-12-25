import { useState } from "react";
import { ScrollView, View } from "react-native";
import { venues } from "./courts";
import { distance, offset } from "./sports";
import { when } from "./fixtures";
import AreaMap from "./AreaMap";
import { Button, Photo, T, grow, row, useMatch } from "./ui";

export default function Nearby({ players, navigation }) {
  const { sport, area, filters, state, theme, simulation } = useMatch();
  const [selected, set] = useState(null);
  const games = state.games.filter(
    (g) =>
      g.sport === sport.name &&
      g.members.length < g.capacity &&
      g.at > Date.now() &&
      g.visibility === "Public" &&
      (simulation !== "No games" || g.hosted),
  );
  const items = [
    ...venues(sport, area).map((v) => ({ title: v.name, point: v.point, id: "court" + v.id, venue: v })),
    ...games.map((g) => ({
      title: g.venue.name + " · Game",
      point: offset(g.venue.point, 0.43, 1),
      id: "game" + g.id,
      game: g,
    })),
    ...players.map((p) => ({ title: p.name, id: "player" + p.id, point: p.point, person: p })),
  ];
  const picked = items.find((i) => i.id === selected) || items.find((i) => i.person) || items[0];
  const { person, game, venue } = picked;
  const invite =
    person &&
    state.challenges.find(
      (c) => c.sport === sport.name && c.opponent === person.id && c.status !== "Completed",
    );
  const span = Math.max(0.11, filters.radius * 0.022);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ height: 318, borderRadius: 20, overflow: "hidden" }}>
        <AreaMap {...{ items, area, span }} onPick={(item) => set(item.id)} />
      </View>
      <ScrollView
        bounces={false}
        overScrollMode="never"
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {items.map((i) => (
          <Button
            small
            key={i.id}
            kind={i === picked ? "primary" : "secondary"}
            onPress={() => set(i.id)}
          >
            {i.title}
          </Button>
        ))}
      </ScrollView>
      <View style={{ backgroundColor: theme.surfaceAlt, padding: 14, gap: 12, borderRadius: 14 }}>
        <View style={[row, { gap: 12 }]}>
          {person && <Photo person={person} />}
          <View style={grow}>
            <T face="scoreDisplay" size={23}>
              {picked.title}
            </T>
            <T>
              {sport.name} · {distance(area, picked.point)} km
            </T>
            <T dim>
              {person
                ? person.division + " · " + person.label
                : game
                  ? when(game.at)
                  : venue.rating + " / 5 · ₹" + venue.price + " per hour"}
            </T>
          </View>
        </View>
        {person ? (
          <Button
            onPress={() =>
              invite
                ? navigation.push("Invitations", { status: invite.status })
                : navigation.push("Challenge", { id: person.id })
            }
          >
            {invite?.status || "Challenge"}
          </Button>
        ) : game ? (
          <Button onPress={() => navigation.push("Game", { id: game.id })}>View game</Button>
        ) : (
          <Button onPress={() => navigation.push("Directions", { venue })}>View location</Button>
        )}
      </View>
      <T dim size={12}>
        Approximate areas · {players.length} players · {games.length} games · 3 venues
      </T>
    </View>
  );
}
