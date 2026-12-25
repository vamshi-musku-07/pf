import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { EXTRA_SPORT_OPTIONS, SPORT_OPTIONS } from "@/constants/onboarding";
import { fonts } from "@/constants/typography";
import { parseCourtGamePostContent } from "@/lib/courtGamePostFormat";

const NAVY = "#081126";
const PANEL = "#0D1830";
const CARD = "#14213D";
const LINE = "rgba(255,255,255,0.07)";
const LIME = "#9AEA62";
const WHITE = "#F6FBEF";
const MUTED = "#9AA4B8";
const DEFAULT_AVATAR = require("../../assets/images/default_profile.webp");

const SPORT_ART = Object.fromEntries(
  [...SPORT_OPTIONS, ...EXTRA_SPORT_OPTIONS].flatMap(({ key, label, image }) => [
    [key.toLowerCase(), image],
    [label.toLowerCase(), image],
  ]),
);
const sportArt = (sport) => SPORT_ART[String(sport || "").trim().toLowerCase()] || null;

function GameRow({ item, game, first, last, requested, onOpen, onJoin }) {
  const spotsLeft = Math.max(0, game.playersNeeded);
  const art = sportArt(game.sport);
  const title = [game.sport, game.venue].filter(Boolean).join(" · ");
  const meta = [
    spotsLeft ? `${spotsLeft} ${spotsLeft === 1 ? "spot" : "spots"} left` : "Full",
    game.when,
  ].filter(Boolean).join(" · ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${meta}`}
      onPress={() => onOpen(item)}
      style={({ pressed }) => [
        styles.row,
        first && styles.rowFirst,
        last && styles.rowLast,
        !last && styles.rowDivider,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.tile}>
        {art ? (
          <Image source={art} style={styles.tileArt} contentFit="contain" />
        ) : (
          <Ionicons name="tennisball-outline" size={20} color={LIME} />
        )}
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>{meta}</Text>
        <View style={styles.hostRow}>
          <Image
            source={item.authorAvatar ? { uri: item.authorAvatar } : DEFAULT_AVATAR}
            style={styles.hostAvatar}
            contentFit="cover"
          />
          <Text style={styles.hostText} numberOfLines={1}>
            {item.authorName || "Player"}
            {game.location ? ` · ${game.location}` : ""}
          </Text>
        </View>
      </View>
      {requested ? (
        <View accessibilityLabel="Request sent" style={[styles.action, styles.actionDone]}>
          <Ionicons name="checkmark" size={18} color={NAVY} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Request to join ${game.sport}`}
          hitSlop={8}
          onPress={() => onJoin(item, game)}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Ionicons name="play" size={14} color={WHITE} style={{ marginLeft: 2 }} />
        </Pressable>
      )}
    </Pressable>
  );
}

export default function FindMatchView({
  games,
  loading,
  refreshing,
  onRefresh,
  requestedPostIds,
  myAvatar,
  topInset,
  bottomPad,
  onBack,
  onOpenProfile,
  onShowAllPosts,
  onBrowseEvents,
  onOpenGame,
  onJoinGame,
}) {
  const [sportFilter, setSportFilter] = useState("all");

  const parsed = useMemo(
    () => games
      .map((item) => ({ item, game: parseCourtGamePostContent(String(item.content || "").trim()) }))
      .filter(({ game }) => game),
    [games],
  );

  const sportCounts = useMemo(() => {
    const counts = new Map();
    parsed.forEach(({ game }) => counts.set(game.sport, (counts.get(game.sport) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [parsed]);

  const activeFilter = sportFilter === "all" || sportCounts.some(([s]) => s === sportFilter)
    ? sportFilter
    : "all";
  const rows = activeFilter === "all" ? parsed : parsed.filter(({ game }) => game.sport === activeFilter);
  const requestedCount = parsed.filter(({ item }) => requestedPostIds.has(String(item._id))).length;
  const openSpots = parsed.reduce(
    (sum, { game }) => sum + Math.max(0, game.playersNeeded),
    0,
  );

  const header = (
    <View>
      <View style={[styles.hero, { paddingTop: topInset + 10 }]}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onBack}
            style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={WHITE} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open your profile"
            onPress={onOpenProfile}
            style={({ pressed }) => [styles.sentPill, pressed && styles.pressed]}
          >
            <Image
              source={myAvatar ? { uri: myAvatar } : DEFAULT_AVATAR}
              style={styles.sentAvatar}
              contentFit="cover"
            />
            <Ionicons name="flash" size={13} color={LIME} />
            <Text style={styles.sentText}>{requestedCount}</Text>
          </Pressable>
        </View>

        <Text style={styles.heroLabel}>Open near you</Text>
        <Text style={styles.heroCount} accessibilityLabel={`${parsed.length} open games`}>
          {loading ? "–" : parsed.length}
        </Text>
        <Text style={styles.heroSub}>
          {parsed.length === 1 ? "game" : "games"} waiting for players
          {openSpots ? ` · ${openSpots} open ${openSpots === 1 ? "spot" : "spots"}` : ""}
        </Text>

        {sportCounts.length ? (
          <View style={styles.pills}>
            {[["all", parsed.length], ...sportCounts].map(([sport, count]) => {
              const selected = activeFilter === sport;
              const art = sport === "all" ? null : sportArt(sport);
              return (
                <Pressable
                  key={sport}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setSportFilter(sport)}
                  style={({ pressed }) => [styles.pill, selected && styles.pillSelected, pressed && styles.pressed]}
                >
                  <View style={[styles.pillDot, selected && styles.pillDotSelected]}>
                    {art ? (
                      <Image source={art} style={styles.pillArt} contentFit="contain" />
                    ) : (
                      <Ionicons name="grid" size={10} color={selected ? LIME : NAVY} />
                    )}
                  </View>
                  <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
                    {sport === "all" ? "All" : sport}
                  </Text>
                  <Text style={[styles.pillCount, selected && styles.pillTextSelected]}>{count}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Open games</Text>
        {parsed.length ? (
          <View style={styles.sectionMetaRow}>
            <Text style={styles.sectionMeta}>{requestedCount} of {parsed.length} requested</Text>
            <View style={styles.sectionRing}>
              <View style={[styles.sectionRingFill, { opacity: requestedCount ? 1 : 0 }]} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <FlatList
        data={loading ? [] : rows}
        keyExtractor={({ item }) => String(item._id)}
        ListHeaderComponent={header}
        renderItem={({ item: row, index }) => (
          <View style={styles.rowWrap}>
            <GameRow
              item={row.item}
              game={row.game}
              first={index === 0}
              last={index === rows.length - 1}
              requested={requestedPostIds.has(String(row.item._id))}
              onOpen={onOpenGame}
              onJoin={onJoinGame}
            />
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={LIME} />
            </View>
          ) : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="search" size={22} color={LIME} />
              </View>
              <Text style={styles.emptyTitle}>No open games right now</Text>
              <Text style={styles.emptyBody}>Pull down to refresh, or find an upcoming event to join.</Text>
              <Pressable
                accessibilityRole="button"
                onPress={onBrowseEvents}
                style={({ pressed }) => [styles.emptyBtn, pressed && styles.pressed]}
              >
                <Text style={styles.emptyBtnText}>Browse events</Text>
              </Pressable>
            </View>
          )
        }
        ListFooterComponent={
          <Pressable
            accessibilityRole="button"
            onPress={onShowAllPosts}
            style={({ pressed }) => [styles.footerLink, pressed && styles.pressed]}
          >
            <Text style={styles.footerText}>Show all posts</Text>
            <Ionicons name="arrow-forward" size={14} color={MUTED} />
          </Pressable>
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={LIME} colors={[LIME]} />
        }
        contentContainerStyle={{ paddingBottom: bottomPad, flexGrow: 1 }}
        style={styles.list}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PANEL },
  list: { flex: 1, backgroundColor: PANEL },
  hero: {
    backgroundColor: NAVY,
    paddingHorizontal: 18,
    paddingBottom: 22,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  sentPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingLeft: 4,
    paddingRight: 12,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  sentAvatar: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: LIME, marginRight: 3 },
  sentText: { color: WHITE, fontFamily: fonts.bold, fontSize: 14 },
  heroLabel: {
    color: MUTED,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    textAlign: "center",
    marginTop: 18,
  },
  heroCount: {
    color: WHITE,
    fontFamily: fonts.scoreDisplay,
    fontSize: 104,
    lineHeight: 108,
    textAlign: "center",
    marginTop: 2,
  },
  heroSub: { color: LIME, fontFamily: fonts.semiBold, fontSize: 13, textAlign: "center" },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 18,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 4,
    paddingRight: 11,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  pillSelected: { backgroundColor: LIME },
  pillDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: LIME,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  pillDotSelected: { backgroundColor: NAVY },
  pillArt: { width: 18, height: 18 },
  pillText: { color: WHITE, fontFamily: fonts.medium, fontSize: 12 },
  pillCount: { color: WHITE, fontFamily: fonts.extraBold, fontSize: 12 },
  pillTextSelected: { color: NAVY },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 12,
  },
  sectionTitle: { color: WHITE, fontFamily: fonts.oswaldSemiBold, fontSize: 20, letterSpacing: 0.2 },
  sectionMetaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sectionMeta: { color: MUTED, fontFamily: fonts.medium, fontSize: 12 },
  sectionRing: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: MUTED,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionRingFill: { width: 6, height: 6, borderRadius: 3, backgroundColor: LIME },
  rowWrap: { paddingHorizontal: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: CARD,
  },
  rowFirst: { borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  rowLast: { borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: LINE },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(154,234,98,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  tileArt: { width: 30, height: 30 },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: WHITE, fontFamily: fonts.semiBold, fontSize: 15 },
  rowMeta: { color: LIME, fontFamily: fonts.medium, fontSize: 12, marginTop: 2 },
  hostRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  hostAvatar: { width: 16, height: 16, borderRadius: 8 },
  hostText: { flex: 1, color: MUTED, fontFamily: fonts.medium, fontSize: 11 },
  action: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  actionDone: { backgroundColor: LIME, borderColor: LIME },
  loadingBox: { paddingVertical: 48, alignItems: "center" },
  empty: {
    marginHorizontal: 14,
    paddingVertical: 32,
    paddingHorizontal: 24,
    borderRadius: 18,
    backgroundColor: CARD,
    alignItems: "center",
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(154,234,98,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { color: WHITE, fontFamily: fonts.oswaldSemiBold, fontSize: 19, marginTop: 14 },
  emptyBody: { color: MUTED, fontFamily: fonts.medium, fontSize: 13, textAlign: "center", marginTop: 6, lineHeight: 19 },
  emptyBtn: {
    marginTop: 16,
    paddingHorizontal: 20,
    height: 42,
    borderRadius: 21,
    backgroundColor: LIME,
    justifyContent: "center",
  },
  emptyBtnText: { color: NAVY, fontFamily: fonts.oswaldSemiBold, fontSize: 15, letterSpacing: 0.3 },
  footerLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 22,
  },
  footerText: { color: MUTED, fontFamily: fonts.semiBold, fontSize: 13 },
  pressed: { opacity: 0.75 },
});
