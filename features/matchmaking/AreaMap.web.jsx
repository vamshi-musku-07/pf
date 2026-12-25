import { View } from "react-native";
import { Icon, Photo, Tap, T, useMatch, ink, lime } from "./ui";

export default function LocalMap({ items, area, span, onPick }) {
  const { theme } = useMatch();
  const pos = (x) => Math.min(86, Math.max(2, 45 + (x * 92) / span)) + "%";
  return (
    <View style={{ flex: 1, backgroundColor: theme.surfaceAlt, overflow: "hidden" }}>
      {[-15, 10, 33, 52, 78, 98].map((n, i) => (
        <View
          key={n}
          style={{
            position: "absolute",
            left: "-30%",
            width: "160%",
            height: i % 2 ? 5 : 10,
            backgroundColor: theme.border,
            top: n + "%",
            transform: [{ rotate: i % 2 ? "34deg" : "-25deg" }],
          }}
        />
      ))}
      <T size={11} style={{ padding: 8 }}>
        Simulated area · {area.name}
      </T>
      {items.map((item) => (
        <Tap
          key={item.id}
          label={item.title}
          onPress={() => onPick(item)}
          hitSlop={4}
          style={{
            position: "absolute",
            top: pos(area.latitude - item.point.latitude),
            left: pos(item.point.longitude - area.longitude),
            borderColor: item.person?.slot.now ? lime : ink,
            backgroundColor: lime,
            borderWidth: 2,
            borderRadius: 24,
            padding: 2,
          }}
        >
          {item.person ? (
            <Photo person={item.person} size={31} />
          ) : (
            <Icon name={item.game ? "people" : "location"} color={ink} />
          )}
        </Tap>
      ))}
    </View>
  );
}
