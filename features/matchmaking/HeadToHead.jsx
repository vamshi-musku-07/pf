import { useState } from "react";
import { ScrollView, Share, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import Svg, { Circle } from "react-native-svg";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Seam } from "./Pass";
import Animated, { FadeIn, FadeInLeft, FadeInRight, Easing } from "react-native-reanimated";
import { useAppearance } from "@/context/AppearanceContext";
import { me } from "./players";
import { Button, Icon, Photo, T, Tap, grow, ink, lime, row, spread, useMatch } from "./ui";
import { venues } from "./courts";

const HERO_GRAY = "#25282D";

export function Versus({ opponent }) {
  const { sport, reduced } = useMatch();
  const { width } = useWindowDimensions();
  const c = {
    stock: HERO_GRAY,
    text: "#F8FAFC",
    accent: lime,
    hairline: "rgba(255,255,255,0.22)",
  };
  const size = Math.round(Math.min(137, (width - 151) / 2));
  return (
    <View style={{ backgroundColor: c.stock, borderRadius: 22, overflow: "hidden", paddingVertical: 14 }}>
      <View style={[row, { justifyContent: "center", gap: 7, marginBottom: 12 }]}>
        <Image source={sport.image} style={{ width: 23, height: 23 }} contentFit="contain" />
        <T face="extraBold" color={c.text} size={11} style={{ letterSpacing: 1.4 }}>
          {sport.name.toUpperCase()}
        </T>
      </View>
      <View style={[row, { alignItems: "flex-start" }]}>
        {[me, opponent].map((p, i) => (
          <Animated.View
            key={p.id}
            entering={
              reduced
                ? undefined
                : (i ? FadeInRight : FadeInLeft)
                    .duration(440)
                    .easing(Easing.out(Easing.cubic))
                    .withInitialValues({ transform: [{ translateX: i ? 35 : -35 }] })
            }
            style={[grow, { gap: 4, alignItems: "center", paddingHorizontal: 4 }]}
          >
            <Photo person={p} size={size} radius={size / 2} />
            <T
              face="scoreDisplay"
              size={width < 360 ? 20 : 24}
              color={c.text}
              style={{ textAlign: "center", marginTop: 4 }}
            >
              {p.name}
            </T>
            <T face="semiBold" size={12} color={c.text}>
              {p.division}
            </T>
          </Animated.View>
        ))}
        <Animated.View
          style={{ position: "absolute", width: "100%", top: size / 2 - 20, alignItems: "center" }}
          entering={reduced ? undefined : FadeIn.delay(190).duration(280)}
        >
          <Image
            source={require("../../assets/matchmaking/versus.png")}
            contentFit="contain"
            style={{ width: size * 0.62, height: 40 }}
          />
        </Animated.View>
      </View>
      <View style={{ marginVertical: 5 }}>
        <Seam color={c.hairline} />
      </View>
      <View style={[row, { alignItems: "center" }]}>
        {[me, opponent].map((p) => (
          <View key={p.id} style={[grow, { alignItems: "center" }]}>
            <T face="scoreDisplay" size={32} color={c.accent} style={{ lineHeight: 36 }}>
              {p.rating}
            </T>
            <T face="bold" size={12} color={c.text}>
              {p.winRate}%
            </T>
          </View>
        ))}
        <View
          style={{ position: "absolute", width: "100%", alignItems: "center", gap: 8, paddingTop: 6 }}
        >
          <T face="extraBold" size={10} color={c.text} style={{ letterSpacing: 1 }}>
            RATING
          </T>
          <T face="extraBold" size={10} color={c.text} style={{ letterSpacing: 1 }}>
            WIN RATE
          </T>
        </View>
      </View>
    </View>
  );
}

const LOSS = "#FF6B6B";

function useProfileColors() {
  const { theme } = useMatch();
  const { isDark } = useAppearance();
  return {
    isDark,
    hero: HERO_GRAY,
    heroText: "#FFFFFF",
    heroDim: "rgba(255,255,255,0.68)",
    heroChip: "rgba(255,255,255,0.12)",
    ring: lime,
    card: theme.surfaceAlt,
    line: theme.border,
    accent: isDark ? lime : "#2F8F1F",
    theme,
  };
}

function HeroButton({ icon, label, onPress, c }) {
  return (
    <Tap
      label={label}
      onPress={onPress}
      hitSlop={4}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: c.heroChip,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={icon} size={20} color={c.heroText} />
    </Tap>
  );
}

function StatsCard({ stats, c }) {
  return (
    <View
      style={[
        row,
        {
          marginHorizontal: 16,
          marginTop: -40,
          paddingVertical: 14,
          borderRadius: 20,
          backgroundColor: c.theme.surface,
          borderWidth: 1,
          borderColor: c.line,
        },
      ]}
    >
      {stats.map(({ key, value, icon, iconColor = "#FF8A1F" }, i) => (
        <View
          key={key}
          style={{
            flex: 1,
            alignItems: "center",
            gap: 3,
            borderLeftWidth: i ? 1 : 0,
            borderLeftColor: c.line,
          }}
        >
          <View style={[row, { gap: 3 }]}>
            {icon ? <Icon name={icon} size={16} color={iconColor} /> : null}
            <T face="scoreDisplay" size={28} style={{ lineHeight: 30 }}>
              {value}
            </T>
          </View>
          <T size={11} dim face="semiBold">
            {key}
          </T>
        </View>
      ))}
    </View>
  );
}

function Segments({ values, value, onChange, c }) {
  return (
    <View style={[row, { backgroundColor: c.card, borderRadius: 16, padding: 4, gap: 4 }]}>
      {values.map((v) => {
        const selected = v === value;
        return (
          <Tap
            key={v}
            selected={selected}
            onPress={() => onChange(v)}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: 12,
              backgroundColor: selected ? c.theme.surface : "transparent",
              borderWidth: selected ? 1 : 0,
              borderColor: c.line,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <T face={selected ? "bold" : "semiBold"} size={13} dim={!selected}>
              {v}
            </T>
          </Tap>
        );
      })}
    </View>
  );
}

function Card({ c, children, style }) {
  return (
    <View style={[{ backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 14 }, style]}>
      {children}
    </View>
  );
}

function CardLabel({ children }) {
  return (
    <T size={11} dim face="extraBold" style={{ letterSpacing: 1, paddingTop: 13, paddingBottom: 2 }}>
      {children}
    </T>
  );
}

function ListRow({ title, subtitle, value, valueColor, last, c }) {
  return (
    <View
      style={[
        spread,
        {
          gap: 10,
          paddingVertical: 12,
          borderBottomWidth: last ? 0 : 1,
          borderBottomColor: c.line,
        },
      ]}
    >
      <View style={{ flexShrink: 1, gap: 2 }}>
        <T face="bold" size={15} numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T size={12} dim numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      <T face="scoreDisplay" size={24} color={valueColor} style={{ flexShrink: 0 }}>
        {value}
      </T>
    </View>
  );
}

function WinRing({ pct, size = 96, stroke = 9, c }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct || 0));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.line} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={c.accent}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - clamped / 100)}
          fill="none"
        />
      </Svg>
      <T face="bold" size={24} style={{ letterSpacing: -0.6, lineHeight: 28 }}>
        {clamped}%
      </T>
      <T face="semiBold" size={10} dim style={{ letterSpacing: 0.8 }}>
        WIN RATE
      </T>
    </View>
  );
}

function MiniStat({ icon, iconColor, value, label, c }) {
  const tileBg = c.isDark ? "rgba(255,255,255,0.05)" : "rgba(8,17,38,0.04)";
  return (
    <View style={{ flex: 1, backgroundColor: tileBg, borderRadius: 14, padding: 12, gap: 6 }}>
      <View style={[row, { gap: 6 }]}>
        <Icon name={icon} size={14} color={iconColor} />
        <T size={11} dim face="semiBold">
          {label}
        </T>
      </View>
      <T face="bold" size={18} style={{ letterSpacing: -0.3 }}>
        {value}
      </T>
    </View>
  );
}

function PerformanceCard({ p, wins, c }) {
  const losses = Math.max(0, p.matches - wins);
  const total = Math.max(1, wins + losses);
  const form = p.form ? p.form.split("") : [];
  return (
    <Card c={c} style={{ paddingBottom: 14 }}>
      <View style={[spread, { paddingTop: 13 }]}>
        <T size={11} dim face="extraBold" style={{ letterSpacing: 1 }}>
          PERFORMANCE
        </T>
        <View
          style={{
            paddingHorizontal: 9,
            paddingVertical: 3,
            borderRadius: 999,
            backgroundColor: c.isDark ? "rgba(255,255,255,0.07)" : "rgba(8,17,38,0.06)",
          }}
        >
          <T size={11} face="semiBold" dim>
            {p.matches} matches
          </T>
        </View>
      </View>

      <View style={[row, { gap: 16, marginTop: 14 }]}>
        <WinRing pct={p.winRate} c={c} />
        <View style={{ flex: 1, gap: 12 }}>
          <View style={spread}>
            <View>
              <T size={11} dim face="semiBold">
                Wins
              </T>
              <T face="bold" size={22} color={c.accent} style={{ letterSpacing: -0.5 }}>
                {wins}
              </T>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <T size={11} dim face="semiBold">
                Losses
              </T>
              <T face="bold" size={22} color={LOSS} style={{ letterSpacing: -0.5 }}>
                {losses}
              </T>
            </View>
          </View>
          <View style={[row, { height: 8, borderRadius: 4, overflow: "hidden", gap: 3 }]}>
            <View style={{ flex: wins / total, backgroundColor: c.accent, borderRadius: 4 }} />
            <View style={{ flex: losses / total, backgroundColor: LOSS, borderRadius: 4 }} />
          </View>
        </View>
      </View>

      {form.length ? (
        <View style={[spread, { marginTop: 16 }]}>
          <T size={12} dim face="semiBold">
            Recent form
          </T>
          <View style={[row, { gap: 6 }]}>
            {form.map((o, i) => (
              <View
                key={i}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 8,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: o === "W" ? c.accent : LOSS,
                }}
              >
                <T face="bold" size={12} color={o === "W" ? "#0A0A0D" : "#FFFFFF"}>
                  {o}
                </T>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={[row, { gap: 10, marginTop: 14 }]}>
        <MiniStat
          c={c}
          icon="flame"
          iconColor="#FF8A3D"
          label="Win streak"
          value={p.streak ? `${p.streak} wins` : "—"}
        />
        <MiniStat
          c={c}
          icon="shield-checkmark"
          iconColor={c.accent}
          label="Reliability"
          value={p.reliability ? `${p.reliability}%` : "—"}
        />
      </View>
    </Card>
  );
}

function Overview({ p, isMe, courts, c }) {
  const wins = p.wins ?? Math.round((p.matches * p.winRate) / 100);
  return (
    <View style={{ gap: 12 }}>
      <PerformanceCard p={p} wins={wins} c={c} />

      {!isMe && (
        <Card c={c} style={{ paddingBottom: 14 }}>
          <CardLabel>HOW YOU COMPARE</CardLabel>
          {[me, p].map((person) => (
            <View key={person.id} style={{ gap: 7, marginTop: 10 }}>
              <View style={spread}>
                <T face="semiBold" size={13}>
                  {person === me ? "You" : p.name}
                </T>
                <T face="bold" size={13}>
                  {person.rating}
                </T>
              </View>
              <View style={{ backgroundColor: c.line, height: 7, borderRadius: 4 }}>
                <View
                  style={{
                    backgroundColor: person === me ? c.accent : c.theme.text,
                    height: 7,
                    borderRadius: 4,
                    width: Math.min(100, (person.rating / 2100) * 100) + "%",
                  }}
                />
              </View>
            </View>
          ))}
          <T size={12} dim style={{ marginTop: 10 }}>
            {Math.abs(me.rating - p.rating)} rating points apart
            {p.record ? ` · Head to head ${p.record[0]}–${p.record[1]}` : ""}
          </T>
        </Card>
      )}

      {!isMe && (
        <Card c={c}>
          <CardLabel>PLAYER DETAILS</CardLabel>
          {[
            ["Playing style", p.style],
            ["Prefers", p.format],
            ["Favourite court", courts[p.court]?.name],
            ["Achievements", Math.floor(wins / 10) * 10 + "+ wins"],
          ]
            .filter(([, value]) => value)
            .map(([label, value], i, list) => (
              <View
                key={label}
                style={[
                  spread,
                  {
                    gap: 10,
                    paddingVertical: 12,
                    borderBottomWidth: i === list.length - 1 ? 0 : 1,
                    borderBottomColor: c.line,
                  },
                ]}
              >
                <T dim size={13}>
                  {label}
                </T>
                <T face="bold" size={13} style={{ flexShrink: 1, textAlign: "right" }}>
                  {value}
                </T>
              </View>
            ))}
        </Card>
      )}
    </View>
  );
}

function History({ p, isMe, sport, c }) {
  const form = isMe ? [] : p.form.split("");
  return (
    <View style={{ gap: 10 }}>
      <View style={spread}>
        <T face="bold" size={16}>
          Latest
        </T>
        <T size={12} face="semiBold" dim>
          Last {form.length || 0} matches
        </T>
      </View>
      <Card c={c}>
        <CardLabel>RECENT</CardLabel>
        {form.length ? (
          form.map((outcome, i) => (
            <ListRow
              key={i}
              c={c}
              title={outcome === "W" ? "Won" : "Lost"}
              subtitle={`${sport.name} · ${p.format || sport.formats[0]}`}
              value={outcome}
              valueColor={outcome === "W" ? c.accent : LOSS}
              last={i === form.length - 1}
            />
          ))
        ) : (
          <T size={13} dim style={{ paddingVertical: 14 }}>
            No match history yet.
          </T>
        )}
      </Card>
    </View>
  );
}

export function Player({ route, navigation }) {
  const { player, sport, area, state, reduced } = useMatch();
  const c = useProfileColors();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState("Overview");
  const id = route.params.id;
  const p = player(id);
  const isMe = id === 0;
  const previous = state.challenges.find(
    (m) => m.opponent === id && m.sport === sport.name && m.status !== "Completed",
  );
  const courts = venues(sport, area);
  const share = () =>
    Share.share({
      message: `${p.name} · ${p.division} · ${p.rating} rating in ${sport.name} on PlayFlash`,
    }).catch(() => {});

  return (
    <View style={{ flex: 1, backgroundColor: c.theme.surface }}>
      <StatusBar style="light" />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24, width: "100%", maxWidth: 680, alignSelf: "center" }}
      >
        <View
          style={{
            backgroundColor: c.hero,
            paddingTop: insets.top + 8,
            paddingHorizontal: 16,
            paddingBottom: 60,
            borderBottomLeftRadius: 30,
            borderBottomRightRadius: 30,
            alignItems: "center",
          }}
        >
          <View style={[spread, { alignSelf: "stretch" }]}>
            <HeroButton c={c} icon="arrow-back" label="Back" onPress={() => navigation.goBack()} />
            <HeroButton c={c} icon="share-outline" label="Share profile" onPress={share} />
          </View>

          <Animated.View
            entering={reduced ? undefined : FadeIn.duration(220)}
            style={{
              width: 116,
              height: 116,
              borderRadius: 58,
              borderWidth: 2,
              borderStyle: "solid",
              borderColor: c.ring,
              alignItems: "center",
              justifyContent: "center",
              marginTop: 2,
            }}
          >
            <Photo person={p} size={100} />
            {p.verified && (
              <View
                style={{
                  position: "absolute",
                  right: 4,
                  bottom: 6,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: c.hero,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="checkmark-circle" size={22} color={c.isDark ? lime : ink} />
              </View>
            )}
          </Animated.View>

          <T
            face="scoreDisplay"
            size={36}
            color={c.heroText}
            style={{ marginTop: 10, lineHeight: 40, letterSpacing: 0.5, textAlign: "center" }}
            numberOfLines={1}
          >
            {p.name.toUpperCase()}
          </T>
          <View
            style={[
              row,
              {
                gap: 5,
                marginTop: 4,
                paddingHorizontal: 11,
                paddingVertical: 5,
                borderRadius: 12,
                backgroundColor: c.heroChip,
              },
            ]}
          >
            <T size={12} face="bold" color={c.heroText}>
              {p.style || p.skill}
            </T>
          </View>
          <T size={12} face="semiBold" color={c.heroDim} style={{ marginTop: 8, textAlign: "center" }}>
            <T size={12} face="extraBold" color={c.heroText}>
              {p.division}
            </T>
            {" · "}
            {p.label ? p.label + " · " : ""}
            {sport.name} · {p.area.name}
          </T>
        </View>

        <StatsCard
          c={c}
          stats={[
            { key: "Win streak", value: p.streak, icon: "flame" },
            { key: "Matches", value: p.matches },
            { key: "Rating", value: p.rating, icon: "trophy", iconColor: c.accent },
          ]}
        />

        <View style={{ paddingHorizontal: 16, marginTop: 16, gap: 16 }}>
          <Segments c={c} values={["Overview", "History"]} value={tab} onChange={setTab} />
          <Animated.View key={tab} entering={reduced ? undefined : FadeIn.duration(140)}>
            {tab === "Overview" ? (
              <Overview c={c} p={p} isMe={isMe} courts={courts} />
            ) : (
              <History c={c} p={p} isMe={isMe} sport={sport} />
            )}
          </Animated.View>
        </View>
      </ScrollView>

      {!isMe && (
        <SafeAreaView
          edges={["bottom"]}
          style={{
            paddingHorizontal: 16,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: c.line,
            backgroundColor: c.theme.surface,
          }}
        >
          <Button
            style={{ marginBottom: 8 }}
            onPress={() =>
              previous
                ? navigation.push("Invitations", { status: previous.status })
                : navigation.push("Challenge", { id })
            }
          >
            {previous
              ? "View " + previous.status.toLowerCase() + " challenge"
              : "Challenge " + p.name.split(" ")[0]}
          </Button>
        </SafeAreaView>
      )}
    </View>
  );
}
