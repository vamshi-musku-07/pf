import { useState } from "react";
import { Switch, View } from "react-native";
import { areas, defaults, types } from "./sports";
import { me, recommendations } from "./players";
import { Sheet, Options, T, Button, grow, row, spread, lime, useMatch, Tap, Icon } from "./ui";

export function Filters({ onClose }) {
  const { sport, area, filters, setSearch, tab, setTab } = useMatch();
  const [draft, set] = useState(filters);
  const count = recommendations(sport, area, draft).length;
  const option = (key, title, values, format = String) => (
    <Options
      title={title}
      values={values}
      value={draft[key]}
      format={format}
      onChange={(v) => set({ ...draft, [key]: v })}
    />
  );
  return (
    <Sheet
      title="Match preferences"
      onClose={onClose}
      footer={
        <View style={[row, { gap: 12 }]}>
          <Button kind="link" onPress={() => set(defaults(sport))}>
            Reset
          </Button>
          <Button
            style={grow}
            onPress={() => {
              setSearch({ filters: draft });
              if (tab !== "Nearby") setTab("For You");
              onClose();
            }}
          >
            Show {count} {count === 1 ? "player" : "players"}
          </Button>
        </View>
      }
    >
      {option("radius", "Search radius", [2, 5, 10, 20], (n) => n + " km")}
      {option(
        "rating",
        "Rating range",
        [50, 150, 300, 600],
        (n) => me.rating - n + "–" + (me.rating + n),
      )}
      {option("type", "Match type", types)}
      {option("format", "Playing format", sport.formats)}
      {["now", "verified"].map((key) => (
        <View key={key} style={spread}>
          <T face="bold">{key === "now" ? "Available now" : "Verified players only"}</T>
          <Switch
            accessibilityLabel={key === "now" ? "Available now" : "Verified players only"}
            value={draft[key]}
            onValueChange={(v) => set({ ...draft, [key]: v })}
            trackColor={{ true: lime }}
          />
        </View>
      ))}
      {!draft.now && option("day", "Preferred date", ["Today", "Tomorrow", "Any"])}
      {!draft.now && option("period", "Preferred time", ["Morning", "Afternoon", "Evening", "Any"])}
      {option("budget", "Budget per player", [100, 200, 300, 500], (n) => "≤ ₹" + n)}
      {option("reliability", "Minimum reliability", [0, 90, 95, 99], (n) => (n ? n + "%" : "Any"))}
    </Sheet>
  );
}

export function Location({ onClose }) {
  const { area, setSearch } = useMatch();
  const [denied, deny] = useState(false);
  return (
    <Sheet title="Playing area" onClose={onClose}>
      <T dim>Hyderabad · Approximate playing areas only</T>
      {areas.map((a) => (
        <Tap
          key={a.name}
          style={[row, { gap: 12, minHeight: 44 }]}
          onPress={() => {
            setSearch({ area: a });
            onClose();
          }}
        >
          <Icon name="location-outline" />
          <T style={grow} face="bold" size={16}>
            {a.name}
          </T>
          {a === area && <Icon name="checkmark" />}
        </Tap>
      ))}
      {denied ? (
        <T>Location access is off in this demo. Select an area above.</T>
      ) : (
        <Button kind="secondary" icon="navigate-outline" onPress={() => deny(true)}>
          Use device location
        </Button>
      )}
    </Sheet>
  );
}

export function Demo({ onClose }) {
  const { simulation, setSearch, setTab } = useMatch();
  return (
    <Sheet title="Demo settings" onClose={onClose}>
      <T dim>Matches, messages and court reservations stay in this session.</T>
      <Options
        title="Simulate a scenario"
        values={["Normal", "Offline", "Timeout", "Declined", "Court taken", "No profile", "No games"]}
        value={simulation}
        onChange={(v) => {
          setSearch({ simulation: v });
          if (v === "No games") setTab("Open Games");
          onClose();
        }}
      />
    </Sheet>
  );
}
