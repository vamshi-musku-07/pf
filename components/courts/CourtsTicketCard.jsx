import { Image, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import Text from "./PlayText";

const MID_NOTCH = 16;
const CORNER_CUT = 14;

function holeCircle(cx, cy, r) {
  return [
    `M ${cx - r} ${cy}`,
    `A ${r} ${r} 0 1 0 ${cx + r} ${cy}`,
    `A ${r} ${r} 0 1 0 ${cx - r} ${cy}`,
    "Z",
  ].join(" ");
}

function buildTicketPath(w, h, dividerX, midR, cornerR) {
  const outer = `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
  const holes = [
    holeCircle(0, 0, cornerR),
    holeCircle(w, 0, cornerR),
    holeCircle(w, h, cornerR),
    holeCircle(0, h, cornerR),
    holeCircle(dividerX, 0, midR),
    holeCircle(dividerX, h, midR),
  ].join(" ");
  return `${outer} ${holes}`;
}

function DetailRow({ label, value, labelColor, valueColor }) {
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, labelColor ? { color: labelColor } : null]}>{label}</Text>
      <Text
        style={[styles.detailValue, valueColor ? { color: valueColor } : null]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

export function CourtsTicketCardSkeleton({ width, height, dividerX, isDark }) {
  const notchX = dividerX ?? width * 0.48;
  const path = buildTicketPath(width, height, notchX, MID_NOTCH, CORNER_CUT);
  const shadowPad = 10;
  const cardFill = isDark ? "#2A2A33" : "#FFFFFF";
  return (
    <View
      style={[
        styles.cardWrap,
        {
          width: width + shadowPad * 2,
          height: height + shadowPad * 2,
          marginHorizontal: -shadowPad,
        },
      ]}
    >
      <View
        style={[
          styles.cardShadow,
          { left: shadowPad, top: shadowPad, width, height, shadowOpacity: isDark ? 0.4 : 0.12 },
        ]}
      >
        <Svg width={width} height={height}>
          <Path d={path} fill={cardFill} fillRule="evenodd" />
        </Svg>
      </View>
    </View>
  );
}

export default function CourtsTicketCard({
  ticket,
  width,
  height,
  dividerX,
  onPress,
  posterSize = 78,
  qrSize = 52,
  isDark,
  colors,
}) {
  const path = buildTicketPath(width, height, dividerX, MID_NOTCH, CORNER_CUT);
  const dots = [];
  const top = MID_NOTCH + 8;
  const bottom = height - MID_NOTCH - 8;
  for (let y = top; y <= bottom; y += 8) dots.push(y);

  const shadowPad = 10;
  const cardFill = isDark ? "#2A2A33" : "#FFFFFF";
  const titleColor = isDark ? colors?.text : "#111827";
  const labelColor = isDark ? colors?.textMuted : "#A3A3A3";
  const valueColor = isDark ? colors?.textSecondary || colors?.text : "#171717";

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.cardWrap,
        {
          width: width + shadowPad * 2,
          height: height + shadowPad * 2,
          marginHorizontal: -shadowPad,
        },
        ticket.muted ? { opacity: 0.6 } : null,
      ]}
    >
      <Svg
        width={width}
        height={height}
        style={{
          position: "absolute",
          left: shadowPad + 3,
          top: shadowPad + 5,
          opacity: isDark ? 0.45 : 0.22,
        }}
      >
        <Path d={path} fill="#000000" fillRule="evenodd" />
      </Svg>

      <View
        style={[
          styles.cardShadow,
          {
            left: shadowPad,
            top: shadowPad,
            width,
            height,
            shadowOpacity: isDark ? 0.4 : 0.18,
          },
        ]}
      >
        <Svg width={width} height={height}>
          <Path d={path} fill={cardFill} fillRule="evenodd" />
          {dots.map((cy) => (
            <Circle key={`d-${cy}`} cx={dividerX} cy={cy} r={2} fill="#9AEA62" />
          ))}
        </Svg>

        <View style={[styles.cardOverlay, { width, height }]} pointerEvents="none">
          <View style={[styles.leftPane, { width: dividerX - 14 }]}>
            <Image
              source={ticket.image}
              style={{ width: posterSize, height: posterSize, borderRadius: 10 }}
              resizeMode="cover"
            />
            {ticket.qr ? (
              <View
                style={
                  isDark
                    ? { backgroundColor: "#FFFFFF", borderRadius: 6, padding: 3 }
                    : null
                }
              >
                <Image
                  source={ticket.qr}
                  style={{ width: qrSize, height: qrSize, borderRadius: 4 }}
                  resizeMode="contain"
                />
              </View>
            ) : null}
          </View>

          <View style={[styles.rightPane, { left: dividerX + 12, right: 16 }]}>
            <Text style={[styles.ticketTitle, { color: titleColor }]} numberOfLines={1}>
              {ticket.title}
            </Text>
            <View style={styles.details}>
              {(ticket.fields || []).map((field) => (
                <DetailRow
                  key={field.label}
                  label={field.label}
                  value={field.value}
                  labelColor={labelColor}
                  valueColor={valueColor}
                />
              ))}
            </View>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardWrap: { alignSelf: "center" },
  cardShadow: {
    position: "absolute",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  cardOverlay: { position: "absolute", top: 0, left: 0 },
  leftPane: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rightPane: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  ticketTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 8,
  },
  details: { gap: 3 },
  detailRow: { flexDirection: "row", alignItems: "center" },
  detailLabel: {
    width: 52,
    fontSize: 11,
    letterSpacing: 0.4,
    fontWeight: "500",
  },
  detailValue: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
  },
});
