import { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useFocusEffect } from "expo-router";
import { useHomeUpcomingGames } from "@/hooks/useHomeUpcomingGames";
import { homeCourtFromCard } from "@/components/teams/AttachBookedCourt";
import PlayTicketScreen from "@/components/courts/PlayTicketScreen";
import { CourtsAuthProvider } from "@/components/courts/useCourtsAuth";
import { getTeamsAPI } from "@/services/TeamApi";
import { fonts } from "@/constants/typography";

const UPCOMING_EMPTY_ICON = require("../assets/images/upcoming-empty-calendar-3d.png");
const COURT_FALLBACK_IMAGE = require("../assets/play/venue-rooftop-court.png");
const LIME = "#9AEA62";

const FONT = {
  heading: fonts.oswaldBold,
  body: fonts.regular,
  bodySemi: fonts.semiBold,
  bodyBold: fonts.bold,
};

function UpcomingTitle({ color }) {
  return <Text style={[S.title, { color }]}>Upcoming</Text>;
}

function TeamLogo({ source, abbrev, size = 56, colors }) {
  return (
    <View
      style={[
        S.logoWrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors?.logoBg ?? "#F3F4F6",
          borderColor: colors?.logoBorder ?? "#E5E7EB",
          borderWidth: colors?.logoBorderWidth ?? 2,
        },
      ]}
    >
      {source ? (
        <ExpoImage
          source={source}
          style={{ width: size - 8, height: size - 8 }}
          contentFit="contain"
          cachePolicy="memory-disk"
        />
      ) : (
        <Text style={[S.logoAbbrev, colors?.teamName ? { color: colors.teamName } : null]}>
          {abbrev}
        </Text>
      )}
    </View>
  );
}

function CardSkeleton({ colors }) {
  const cardBg = colors?.skeletonCardBg ?? "#F3F4F6";
  const cardBorder = colors?.skeletonCardBorder ?? "#E5E7EB";
  const bone = colors?.skeletonBone ?? "#E5E7EB";
  return (
    <View
      style={[
        S.card,
        {
          backgroundColor: cardBg,
          borderColor: cardBorder,
          borderWidth: 1,
          shadowOpacity: 0,
          elevation: 0,
        },
      ]}
    >
      <View style={[S.skeletonLine, { width: "55%", alignSelf: "center", backgroundColor: bone }]} />
      <View style={[S.matchRow, { marginTop: 18 }]}>
        <View style={[S.skeletonCircle, { width: 56, height: 56, borderRadius: 28, backgroundColor: bone }]} />
        <View style={{ flex: 1, alignItems: "center", gap: 8 }}>
          <View style={[S.skeletonLine, { width: 72, height: 18, backgroundColor: bone }]} />
          <View style={[S.skeletonLine, { width: 96, backgroundColor: bone }]} />
        </View>
        <View style={[S.skeletonCircle, { width: 56, height: 56, borderRadius: 28, backgroundColor: bone }]} />
      </View>
    </View>
  );
}

function UpcomingMatchCard({ item, onPress, colors }) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[
        S.card,
        {
          backgroundColor: colors.cardBg,
          borderColor: colors.cardBorder,
          borderWidth: colors.cardBorderWidth,
          shadowOpacity: colors.cardShadowOpacity,
        },
      ]}
    >
      <View style={S.eventBadgeWrap}>
        <View style={[S.eventBadgeChip, { backgroundColor: colors.badgeBg }]}>
          <Text style={[S.eventBadgeChipText, { color: colors.badgeText }]} numberOfLines={1}>
            {item.eventLabel}
          </Text>
        </View>
      </View>

      <View style={[S.matchRow, { marginTop: 36 }]}>
        <View style={S.sideCol}>
          <TeamLogo
            source={item.homeTeam.logo}
            abbrev={item.homeTeam.abbrev}
            colors={colors}
          />
          <Text style={[S.teamName, { color: colors.teamName }]} numberOfLines={2}>
            {item.homeTeam.name}
          </Text>
        </View>

        <View style={S.centerCol}>
          <Text style={[S.time, { color: colors.time }]}>{item.timeLabel}</Text>
          <Text style={[S.dateText, { color: colors.date }]}>
            {item.dateLongLabel || item.dateLabel || "Date TBD"}
          </Text>
          {item.place ? (
            <View style={S.placeRow}>
              <Ionicons name="location" size={13} color="#15803D" />
              <Text style={[S.place, { color: colors.place }]} numberOfLines={2}>
                {item.place}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={S.sideCol}>
          <TeamLogo
            source={item.awayTeam.logo}
            abbrev={item.awayTeam.abbrev}
            colors={colors}
          />
          <Text style={[S.teamName, { color: colors.teamName }]} numberOfLines={2}>
            {item.awayTeam.name}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function UpcomingTbdCard({ item, onPress, colors }) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[
        S.card,
        {
          backgroundColor: colors.cardBg,
          borderColor: colors.cardBorder,
          borderWidth: colors.cardBorderWidth,
          shadowOpacity: colors.cardShadowOpacity,
        },
      ]}
    >
      <View style={S.eventBadgeWrap}>
        <View style={[S.eventBadgeChip, { backgroundColor: colors.badgeBg }]}>
          <Text style={[S.eventBadgeChipText, { color: colors.badgeText }]} numberOfLines={1}>
            {item.eventLabel}
          </Text>
        </View>
      </View>

      <View style={[S.tbdRow, { marginTop: 20 }]}>
        <View style={S.tbdTeamCol}>
          <TeamLogo
            source={item.homeTeam.logo}
            abbrev={item.homeTeam.abbrev}
            size={60}
            colors={colors}
          />
          <Text style={[S.teamName, { color: colors.teamName }]} numberOfLines={2}>
            {item.homeTeam.name}
          </Text>
        </View>

        <View style={S.centerCol}>
          <Text style={[S.time, { color: colors.time }]}>{item.timeLabel}</Text>
          <Text style={[S.dateText, { color: colors.date }]}>
            {item.dateLongLabel || item.dateLabel || "Date TBD"}
          </Text>
          {item.place ? (
            <View style={S.placeRow}>
              <Ionicons name="location" size={13} color="#15803D" />
              <Text style={[S.place, { color: colors.place }]} numberOfLines={2}>
                {item.place}
              </Text>
            </View>
          ) : (
            <Text style={[S.tbdHint, { color: colors.date }]}>Add venue in Schedule</Text>
          )}
        </View>

        <View style={S.tbdRight}>
          <Ionicons name="person-add-outline" size={28} color={colors.date} />
          <Text style={[S.tbdVs, { color: colors.date }]}>TBD</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const EVENT_CATEGORY_META = {
  sports: { icon: "football-outline", accent: "#16A34A", soft: "#DCFCE7" },
  fitness: { icon: "fitness-outline", accent: "#EA580C", soft: "#FFEDD5" },
  gaming: { icon: "game-controller-outline", accent: "#7C3AED", soft: "#EDE9FE" },
  music: { icon: "musical-notes-outline", accent: "#DB2777", soft: "#FCE7F3" },
  food: { icon: "restaurant-outline", accent: "#D97706", soft: "#FEF3C7" },
  tech: { icon: "hardware-chip-outline", accent: "#2563EB", soft: "#DBEAFE" },
  arts: { icon: "color-palette-outline", accent: "#C026D3", soft: "#FAE8FF" },
  networking: { icon: "people-outline", accent: "#0891B2", soft: "#CFFAFE" },
  outdoor: { icon: "trail-sign-outline", accent: "#059669", soft: "#D1FAE5" },
  workshop: { icon: "construct-outline", accent: "#4F46E5", soft: "#E0E7FF" },
  "volunteer work": { icon: "heart-outline", accent: "#DC2626", soft: "#FEE2E2" },
  fundraiser: { icon: "gift-outline", accent: "#9333EA", soft: "#F3E8FF" },
  "social event": { icon: "sparkles-outline", accent: "#0284C7", soft: "#E0F2FE" },
  other: { icon: "calendar-outline", accent: "#475569", soft: "#E2E8F0" },
};

function getEventCategoryMeta(category) {
  return EVENT_CATEGORY_META[String(category || "").toLowerCase()] || EVENT_CATEGORY_META.other;
}

function UpcomingJoinedEventCard({ item, onPress, colors, isDark }) {
  const meta = getEventCategoryMeta(item.category);
  const start = new Date(item.startTime);
  const month = Number.isFinite(start.getTime())
    ? start.toLocaleDateString(undefined, { month: "short" }).toUpperCase()
    : "TBD";
  const day = Number.isFinite(start.getTime()) ? String(start.getDate()) : "—";
  const spots =
    item.maxParticipants > 0
      ? `${item.participantCount}/${item.maxParticipants} going`
      : `${item.participantCount} going`;

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[
        S.joinedEventCard,
        {
          backgroundColor: colors.cardBg,
          borderColor: colors.cardBorder,
          borderWidth: colors.cardBorderWidth,
          shadowOpacity: colors.cardShadowOpacity,
        },
      ]}
    >
      <View style={S.joinedDateTile}>
        <View style={[S.joinedCalendarHeader, { backgroundColor: meta.accent }]}>
          <View style={S.joinedCalendarRingRow}>
            <View style={S.joinedCalendarRing} />
            <View style={S.joinedCalendarRing} />
          </View>
          <Text style={S.joinedMonth}>{month}</Text>
        </View>
        <Text style={S.joinedDay}>{day}</Text>
      </View>

      <View style={S.joinedEventBody}>
        <View style={S.joinedBadgeRow}>
          <View style={[S.joinedCategoryBadge, { backgroundColor: isDark ? `${meta.accent}28` : meta.soft }]}>
            <Ionicons name={meta.icon} size={13} color={meta.accent} />
            <Text style={[S.joinedCategoryText, { color: meta.accent }]} numberOfLines={1}>
              {item.eventLabel}
            </Text>
          </View>
          <View style={S.joinedStatusBadge}>
            <Ionicons name="checkmark-circle" size={13} color="#15803D" />
            <Text style={S.joinedStatusText}>Joined</Text>
          </View>
        </View>

        <Text style={[S.joinedTitle, { color: colors.teamName }]} numberOfLines={2}>
          {item.title}
        </Text>

        <View style={S.joinedMetaRow}>
          <View style={S.joinedMetaItem}>
            <Ionicons name="time-outline" size={14} color={meta.accent} />
            <Text style={[S.joinedMetaText, { color: colors.place }]} numberOfLines={1}>
              {item.timeLabel}
            </Text>
          </View>
          <View style={S.joinedMetaItem}>
            <Ionicons name="people-outline" size={14} color={meta.accent} />
            <Text style={[S.joinedMetaText, { color: colors.place }]} numberOfLines={1}>
              {spots}
            </Text>
          </View>
        </View>

        {item.place ? (
          <View style={S.joinedLocationRow}>
            <Ionicons name="location-outline" size={14} color={meta.accent} />
            <Text style={[S.joinedLocation, { color: colors.date }]} numberOfLines={1}>
              {item.place}
            </Text>
          </View>
        ) : null}

        {item.creatorName ? (
          <View style={S.joinedLocationRow}>
            <Ionicons name="person-circle-outline" size={14} color={meta.accent} />
            <Text style={[S.joinedLocation, { color: colors.date }]} numberOfLines={1}>
              Hosted by {item.creatorName}
            </Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

function TicketDetail({ icon, label, value, colors, accent }) {
  if (!value) return null;
  return (
    <View style={S.ticketDetail}>
      <Ionicons name={icon} size={13} color={accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[S.ticketDetailLabel, { color: colors.date }]}>{label}</Text>
        <Text style={[S.ticketDetailValue, { color: colors.teamName }]} numberOfLines={1}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function UpcomingCourtTicketCard({ item, onPress, onViewTicket, onCreateTeam, linkedTeamId, onGoToTeam, colors, isDark }) {
  const accent = "#15803D";
  const notchBg = isDark ? "#0A0A0C" : "#F3F4F6";
  const live = item.statusLabel === "Live now" || item.statusLabel === "Checked in";

  return (
    <TouchableOpacity
      activeOpacity={onPress ? 0.88 : 1}
      disabled={!onPress}
      onPress={onPress}
      style={[
        S.ticketCard,
        {
          backgroundColor: colors.cardBg,
          borderColor: colors.cardBorder,
          borderWidth: colors.cardBorderWidth,
          shadowOpacity: colors.cardShadowOpacity,
        },
      ]}
    >
      <View style={S.ticketTop}>
        <ExpoImage
          source={item.cover ? { uri: item.cover } : COURT_FALLBACK_IMAGE}
          style={S.ticketPoster}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
        <View style={S.ticketHead}>
          <View style={S.joinedBadgeRow}>
            <View style={[S.joinedCategoryBadge, { backgroundColor: isDark ? "#14532D" : "#DCFCE7" }]}>
              <Ionicons name="tennisball-outline" size={13} color={isDark ? "#86EFAC" : accent} />
              <Text
                style={[S.joinedCategoryText, { color: isDark ? "#86EFAC" : accent }]}
                numberOfLines={1}
              >
                {item.eventLabel}
              </Text>
            </View>
            {item.isJoinedCourtGame ? (
              <View style={[S.joinedStatusBadge, live ? { backgroundColor: "#FEF3C7" } : null]}>
                <Ionicons
                  name={live ? "radio-button-on" : "checkmark-circle"}
                  size={12}
                  color={live ? "#B45309" : "#15803D"}
                />
                <Text style={[S.joinedStatusText, live ? { color: "#B45309" } : null]}>
                  {item.statusLabel}
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                onPress={onViewTicket}
                activeOpacity={0.8}
                style={S.ticketViewTopBtn}
              >
                <Ionicons name="qr-code-outline" size={12} color="#081126" />
                <Text style={S.ticketViewTopText}>View ticket</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={[S.joinedTitle, { color: colors.teamName }]} numberOfLines={2}>
            {item.title}
          </Text>
          {item.place ? (
            <View style={S.joinedLocationRow}>
              <Ionicons name="location-outline" size={13} color={accent} />
              <Text style={[S.joinedLocation, { color: colors.date }]} numberOfLines={1}>
                {item.place}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={S.ticketDetailsGrid}>
        <TicketDetail icon="calendar-outline" label="DATE" value={item.dateLongLabel} colors={colors} accent={accent} />
        <TicketDetail icon="time-outline" label="TIME" value={item.timeLabel} colors={colors} accent={accent} />
        <TicketDetail icon="grid-outline" label="COURT" value={item.courtName} colors={colors} accent={accent} />
        <TicketDetail icon="hourglass-outline" label="DURATION" value={item.durationLabel} colors={colors} accent={accent} />
      </View>

      <View style={S.ticketDivider}>
        <View style={[S.ticketNotch, S.ticketNotchLeft, { backgroundColor: notchBg }]} />
        <View style={[S.ticketDash, { borderColor: colors.date }]} />
        <View style={[S.ticketNotch, S.ticketNotchRight, { backgroundColor: notchBg }]} />
      </View>

      <View style={S.ticketFooter}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[S.ticketDetailLabel, { color: colors.date }]}>
            {item.isJoinedCourtGame ? "HOSTED BY" : "BOOKING ID"}
          </Text>
          <Text style={[S.ticketCode, { color: colors.teamName }]} numberOfLines={1}>
            {item.isJoinedCourtGame ? item.hostName || "Host" : item.ticketCode || "—"}
          </Text>
        </View>
        {!item.isJoinedCourtGame && item.amountLabel ? (
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[S.ticketDetailLabel, { color: colors.date }]}>PAID</Text>
            <Text style={[S.ticketCode, { color: colors.teamName }]}>{item.amountLabel}</Text>
          </View>
        ) : null}
      </View>

      {linkedTeamId && onGoToTeam ? (
        <View style={S.ticketCtaWrap}>
          <TouchableOpacity
            onPress={onGoToTeam}
            activeOpacity={0.85}
            style={S.ticketCreateTeamBtn}
          >
            <Ionicons name="people-outline" size={16} color="#081126" />
            <Text style={S.ticketCreateTeamText}>Go to team</Text>
            <Ionicons name="arrow-forward" size={15} color="#081126" />
          </TouchableOpacity>
        </View>
      ) : onCreateTeam ? (
        <View style={S.ticketCtaWrap}>
          <TouchableOpacity
            onPress={onCreateTeam}
            activeOpacity={0.85}
            style={S.ticketCreateTeamBtn}
          >
            <Ionicons name="people-outline" size={16} color="#081126" />
            <Text style={S.ticketCreateTeamText}>Create your team</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

export default function HomeUpcomingGamesSection({
  onReady,
  isSignedIn = true,
  isDark = false,
}) {
  const colors = isDark
    ? {
        title: "#F5F5F7",
        subtitle: "#A1A1AA",
        cardBg: "#1C1C1E",
        cardBorder: "transparent",
        cardBorderWidth: 0,
        cardShadowOpacity: 0.35,
        teamName: "#F5F5F7",
        time: "#F5F5F7",
        date: "#A1A1AA",
        place: "#D4D4D8",
        emptyTitle: "#F5F5F7",
        emptyBody: "#A1A1AA",
        emptyBox: "#1C1C1E",
        emptyBorder: "#2C2C2E",
        emptySecondaryBorder: "#3F3F46",
        refreshBg: "#2C2C2E",
        refreshBorder: "#2C2C2E",
        refreshIcon: "#A1A1AA",
        logoBg: "#2C2C2E",
        logoBorder: "#3A3A3C",
        logoBorderWidth: 1,
        badgeBg: "#2C2C2E",
        badgeText: "#F5F5F7",
        skeletonBone: "#2C2C2E",
        skeletonCardBg: "#1C1C1E",
        skeletonCardBorder: "#2C2C2E",
      }
    : {
        title: "#111827",
        subtitle: "#6B7280",
        cardBg: "#FFFFFF",
        cardBorder: "#D1D5DB",
        cardBorderWidth: 1,
        cardShadowOpacity: 0.1,
        teamName: "#111827",
        time: "#111827",
        date: "#6B7280",
        place: "#374151",
        emptyTitle: "#111827",
        emptyBody: "#6B7280",
        emptyBox: "#FFFFFF",
        emptyBorder: "#E8EBE4",
        emptySecondaryBorder: "#D1D5DB",
        refreshBg: "#FFFFFF",
        refreshBorder: "#E5E7EB",
        refreshIcon: "#6B7280",
        logoBg: "#F3F4F6",
        logoBorder: "#E5E7EB",
        logoBorderWidth: 2,
        badgeBg: "#1F2937",
        badgeText: "#F3F4F6",
        skeletonBone: "#E5E7EB",
        skeletonCardBg: "#F3F4F6",
        skeletonCardBorder: "#E5E7EB",
      };
  const router = useRouter();
  const { upcoming, loading, refreshing, error, refresh } = useHomeUpcomingGames();
  const [ticketBooking, setTicketBooking] = useState(null);
  const [teamIdByBookingId, setTeamIdByBookingId] = useState({});
  const [myTeams, setMyTeams] = useState([]);

  const loadBookingTeamMap = useCallback(async () => {
    if (!isSignedIn) return;
    const merged = {};
    try {
      const raw = await AsyncStorage.getItem("court_booking_team_map_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") Object.assign(merged, parsed);
      }
    } catch {
      /* ignore */
    }
    try {
      const res = await getTeamsAPI();
      const list = res?.data || res?.teams || [];
      setMyTeams(Array.isArray(list) ? list : []);
      for (const t of list) {
        const bId = String(t?.homeCourt?.bookingId || "");
        const tId = String(t?._id || t?.id || "");
        if (bId && tId) merged[bId] = tId;
      }
    } catch {
      /* ignore */
    }
    setTeamIdByBookingId(merged);
  }, [isSignedIn]);

  const resolveLinkedTeamId = useCallback(
    (item) => {
      const bId = String(item?.bookingId || "");
      if (bId && teamIdByBookingId[bId]) return teamIdByBookingId[bId];
      const venue = String(item?.title || "").trim().toLowerCase();
      if (!venue || myTeams.length === 0) return "";
      const match = myTeams.find((t) => {
        const loc = String(t?.location || "").trim().toLowerCase();
        return loc && loc.includes(venue);
      });
      return match ? String(match._id || match.id || "") : "";
    },
    [teamIdByBookingId, myTeams],
  );

  useFocusEffect(
    useCallback(() => {
      loadBookingTeamMap();
    }, [loadBookingTeamMap]),
  );

  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) refresh({ silent: true });
    }, [refresh, isSignedIn]),
  );

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    onReadyRef.current?.({ refresh });
  }, [refresh]);

  const openItem = useCallback(
    (item) => {
      if (item?.kind === "courtBooking") {
        return;
      }
      if (item?.kind === "joinedEvent" && item.eventId) {
        router.push({
          pathname: "/events",
          params: { eventId: String(item.eventId), backTo: "home" },
        });
        return;
      }
      if (!item?.teamId) return;
      router.push({
        pathname: `/team/${item.teamId}`,
        params: {
          initialTab: item.gameId ? "STATS" : "SCHEDULE",
          ...(item.gameId ? { gameId: String(item.gameId) } : {}),
        },
      });
    },
    [router],
  );

  const openCreateTeam = useCallback(() => {
    router.push({
      pathname: "/(tabs)/CreateTeam",
      params: { backTo: "home" },
    });
  }, [router]);

  const openEvents = useCallback(() => {
    router.push({ pathname: "/events", params: { backTo: "home" } });
  }, [router]);

  if (!isSignedIn) {
    return (
      <View style={S.section}>
        <UpcomingTitle color={colors.title} />
        <Text style={[S.subtitle, { color: colors.subtitle }]}>Games, court bookings and events</Text>
        <View
          style={[
            S.emptyBox,
            {
              marginTop: 12,
              backgroundColor: colors.emptyBox,
              borderColor: colors.emptyBorder,
            },
          ]}
        >
          <View style={S.emptyIconWrap}>
            <Ionicons name="lock-closed-outline" size={28} color={LIME} />
          </View>
          <Text style={[S.emptyTitle, { color: colors.emptyTitle }]}>
            Sign in to see your schedule
          </Text>
          <Text style={[S.emptyBody, { color: colors.emptyBody }]}>
            Team games, court bookings and events you join will show up here.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={S.section}>
      <View style={S.headerRow}>
        <View>
          <UpcomingTitle color={colors.title} />
          <Text style={[S.subtitle, { color: colors.subtitle }]}>Games, court bookings and events</Text>
        </View>
        <TouchableOpacity
          onPress={() => refresh({ force: true })}
          style={[
            S.refreshBtn,
            { backgroundColor: colors.refreshBg, borderColor: colors.refreshBorder },
          ]}
          hitSlop={12}
          disabled={refreshing}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.refreshIcon} />
          ) : (
            <Ionicons name="refresh" size={18} color={colors.refreshIcon} />
          )}
        </TouchableOpacity>
      </View>

      {loading && upcoming.length === 0 ? (
        <View style={S.list}>
          <CardSkeleton colors={colors} />
          <CardSkeleton colors={colors} />
        </View>
      ) : error ? (
        <View
          style={[
            S.emptyBox,
            { backgroundColor: colors.emptyBox, borderColor: colors.emptyBorder },
          ]}
        >
          <View style={S.emptyIconWrap}>
            <Ionicons name="cloud-offline-outline" size={26} color="#6B7280" />
          </View>
          <Text style={[S.emptyTitle, { color: colors.emptyTitle }]}>
            Couldn’t load your schedule
          </Text>
          <Text style={[S.emptyBody, { color: colors.emptyBody }]}>{error}</Text>
          <TouchableOpacity
            onPress={() => refresh({ force: true })}
            style={S.emptyBtn}
            activeOpacity={0.85}
          >
            <Text style={S.emptyBtnText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : upcoming.length === 0 ? (
        <View
          style={[
            S.emptyBox,
            { backgroundColor: colors.emptyBox, borderColor: colors.emptyBorder },
          ]}
        >
          <ExpoImage
            source={UPCOMING_EMPTY_ICON}
            style={S.emptyEventIcon}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={0}
          />
          <Text style={[S.emptyEyebrow, { color: colors.emptyBody }]}>YOUR SCHEDULE</Text>
          <Text style={[S.emptyTitle, { color: colors.emptyTitle }]}>
            Nothing booked yet
          </Text>
          <Text style={[S.emptyBody, { color: colors.emptyBody }]}>
            Book a court, create a team to schedule games, or browse local events to join.
          </Text>
          <TouchableOpacity onPress={openEvents} style={S.emptyBtn} activeOpacity={0.85}>
            <Ionicons name="compass-outline" size={16} color="#111827" />
            <Text style={S.emptyBtnText}>Browse events</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={openCreateTeam}
            style={[
              S.emptySecondaryBtn,
              { borderColor: colors.emptySecondaryBorder },
            ]}
            activeOpacity={0.85}
          >
            <Text style={[S.emptySecondaryText, { color: colors.emptyTitle }]}>
              Create a team
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={S.list}>
          {upcoming.map((item) =>
            item.kind === "courtBooking" ? (
              <UpcomingCourtTicketCard
                key={String(item.id)}
                item={item}
                colors={colors}
                isDark={isDark}
                linkedTeamId={resolveLinkedTeamId(item)}
                onGoToTeam={() => {
                  const tId = resolveLinkedTeamId(item);
                  if (tId) router.push(`/team/${tId}`);
                }}
                onViewTicket={() => {
                  if (item.booking) setTicketBooking(item.booking);
                }}
                onCreateTeam={() => {
                  const court = homeCourtFromCard(item);
                  router.push({
                    pathname: "/(tabs)/CreateTeam",
                    params: {
                      backTo: "home",
                      ...(court.bookingId || court.venueName
                        ? { homeCourt: JSON.stringify(court) }
                        : {}),
                      ...(court.sport ? { sport: court.sport } : {}),
                    },
                  });
                }}
              />
            ) : item.kind === "joinedEvent" ? (
              <UpcomingJoinedEventCard
                key={String(item.id)}
                item={item}
                colors={colors}
                isDark={isDark}
                onPress={() => openItem(item)}
              />
            ) : item.hasOpponent ? (
              <UpcomingMatchCard
                key={String(item.id)}
                item={item}
                colors={colors}
                onPress={() => openItem(item)}
              />
            ) : (
              <UpcomingTbdCard
                key={String(item.id)}
                item={item}
                colors={colors}
                onPress={() => openItem(item)}
              />
            ),
          )}
        </View>
      )}

      <Modal
        visible={Boolean(ticketBooking)}
        animationType="slide"
        onRequestClose={() => setTicketBooking(null)}
        statusBarTranslucent
      >
        {ticketBooking ? (
          <CourtsAuthProvider>
            <PlayTicketScreen
              bookings={[ticketBooking]}
              onClose={() => setTicketBooking(null)}
            />
          </CourtsAuthProvider>
        ) : null}
      </Modal>
    </View>
  );
}

const S = StyleSheet.create({
  ticketCard: {
    borderRadius: 20,
    paddingTop: 14,
    borderWidth: 1,
    shadowColor: "#0F172A",
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 0,
    overflow: "hidden",
  },
  ticketTop: {
    flexDirection: "row",
    paddingHorizontal: 14,
    gap: 12,
  },
  ticketPoster: {
    width: 76,
    height: 76,
    borderRadius: 14,
    backgroundColor: "#E5E7EB",
  },
  ticketHead: {
    flex: 1,
    minWidth: 0,
  },
  ticketDetailsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 14,
    marginTop: 14,
    rowGap: 10,
  },
  ticketDetail: {
    width: "50%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingRight: 8,
  },
  ticketDetailLabel: {
    fontSize: 9,
    letterSpacing: 0.8,
    fontFamily: FONT.bodySemi,
  },
  ticketDetailValue: {
    marginTop: 1,
    fontSize: 12,
    fontFamily: FONT.bodyBold,
  },
  ticketDivider: {
    marginTop: 14,
    height: 20,
    justifyContent: "center",
  },
  ticketDash: {
    marginHorizontal: 16,
    borderTopWidth: 1,
    borderStyle: "dashed",
    opacity: 0.5,
  },
  ticketNotch: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  ticketNotchLeft: { left: -10 },
  ticketNotchRight: { right: -10 },
  ticketFooter: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 14,
  },
  ticketCode: {
    marginTop: 1,
    fontSize: 13,
    fontFamily: FONT.bodyBold,
    letterSpacing: 0.4,
  },
  ticketViewTopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: LIME,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  ticketViewTopText: {
    fontSize: 11.5,
    fontFamily: FONT.bodyBold,
    color: "#081126",
  },
  ticketCtaWrap: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 2,
  },
  ticketCreateTeamBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: LIME,
    height: 44,
    borderRadius: 12,
  },
  ticketCreateTeamText: {
    fontSize: 14,
    fontFamily: FONT.bodyBold,
    color: "#081126",
  },
  ticketViewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: LIME,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  ticketViewText: {
    fontSize: 12,
    fontFamily: FONT.bodyBold,
    color: "#111827",
  },
  section: {
    marginBottom: 22,
    marginTop: 4,
    zIndex: 2,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: {
    fontSize: 24,
    fontFamily: fonts.jakarta,
    letterSpacing: -0.5,
    color: "#111827",
  },
  subtitle: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: FONT.bodySemi,
    color: "#6B7280",
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    gap: 14,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    shadowColor: "#0F172A",
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 0,
    minHeight: 168,
  },
  joinedEventCard: {
    minHeight: 148,
    borderRadius: 20,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    shadowColor: "#0F172A",
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 0,
    overflow: "hidden",
  },
  joinedDateTile: {
    width: 62,
    height: 76,
    borderRadius: 14,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginRight: 13,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 0,
  },
  joinedCalendarHeader: {
    width: "100%",
    height: 31,
    alignItems: "center",
    justifyContent: "center",
  },
  joinedCalendarRingRow: {
    position: "absolute",
    top: -3,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-around",
    paddingHorizontal: 8,
  },
  joinedCalendarRing: {
    width: 4,
    height: 9,
    borderRadius: 2,
    backgroundColor: "#FFFFFF",
    opacity: 0.95,
  },
  joinedMonth: {
    color: "#FFFFFF",
    fontSize: 11,
    fontFamily: FONT.bodyBold,
    letterSpacing: 0.7,
  },
  joinedDay: {
    marginTop: 5,
    color: "#111827",
    fontSize: 26,
    lineHeight: 29,
    fontFamily: FONT.bodyBold,
  },
  joinedEventBody: {
    flex: 1,
    minWidth: 0,
  },
  joinedBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 7,
  },
  joinedCategoryBadge: {
    maxWidth: "58%",
    minHeight: 25,
    borderRadius: 999,
    paddingHorizontal: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  joinedCategoryText: {
    flexShrink: 1,
    fontSize: 10,
    fontFamily: FONT.bodyBold,
  },
  joinedStatusBadge: {
    minHeight: 25,
    borderRadius: 999,
    paddingHorizontal: 8,
    backgroundColor: "#DCFCE7",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  joinedStatusText: {
    color: "#15803D",
    fontSize: 10,
    fontFamily: FONT.bodyBold,
  },
  joinedTitle: {
    fontSize: 18,
    lineHeight: 22,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
  },
  joinedMetaRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  joinedMetaItem: {
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  joinedMetaText: {
    flexShrink: 1,
    fontSize: 11,
    fontFamily: FONT.bodyBold,
  },
  joinedLocationRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 4,
  },
  joinedLocation: {
    flex: 1,
    fontSize: 11,
    fontFamily: FONT.bodySemi,
  },
  eventBadgeWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1,
  },
  eventBadge: {
    textAlign: "center",
    backgroundColor: "#E5E7EB",
    color: "#111827",
    fontSize: 12,
    fontFamily: FONT.bodyBold,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    overflow: "hidden",
  },
  tbdSubBadge: {
    position: "absolute",
    top: 32,
    alignSelf: "center",
    fontSize: 10,
    fontFamily: FONT.bodyBold,
    color: "#92400E",
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    zIndex: 1,
  },
  matchRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 6,
  },
  sideCol: {
    width: 88,
    alignItems: "center",
  },
  centerCol: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 0,
    paddingHorizontal: 4,
  },
  logoWrap: {
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "#E5E7EB",
  },
  eventBadgeChip: {
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  eventBadgeChipText: {
    fontSize: 12,
    fontFamily: FONT.bodyBold,
  },
  logoAbbrev: {
    color: "#111827",
    fontFamily: FONT.bodyBold,
    fontSize: 13,
  },
  teamName: {
    marginTop: 8,
    fontSize: 13,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
    color: "#111827",
    textAlign: "center",
    lineHeight: 16,
  },
  time: {
    fontSize: 22,
    fontFamily: FONT.bodyBold,
    color: "#111827",
    textAlign: "center",
  },
  dateText: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: FONT.bodyBold,
    color: "#4B5563",
    textAlign: "center",
  },
  placeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    marginTop: 8,
    maxWidth: "100%",
    paddingHorizontal: 2,
  },
  place: {
    flex: 1,
    fontSize: 11,
    fontFamily: FONT.bodySemi,
    color: "#374151",
    lineHeight: 14,
  },
  tbdTopBadge: {
    alignSelf: "center",
    backgroundColor: "#FEF3C7",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 12,
  },
  tbdTopBadgeText: {
    fontSize: 10,
    fontFamily: FONT.bodyBold,
    color: "#92400E",
  },
  tbdRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tbdTeamCol: {
    width: 92,
    alignItems: "center",
  },
  tbdRight: {
    width: 72,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
  },
  tbdVs: {
    marginTop: 6,
    fontSize: 12,
    fontFamily: FONT.bodyBold,
    color: "#9CA3AF",
  },
  tbdHint: {
    marginTop: 8,
    fontSize: 11,
    color: "#9CA3AF",
    textAlign: "center",
    fontFamily: FONT.bodySemi,
  },
  emptyBox: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E8EBE4",
    paddingTop: 26,
    paddingBottom: 22,
    paddingHorizontal: 22,
    alignItems: "center",
    minHeight: 200,
    justifyContent: "center",
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(154,234,98,0.16)",
    marginBottom: 4,
  },
  emptyEventIcon: {
    width: 108,
    height: 108,
    marginBottom: 2,
  },
  emptyEyebrow: {
    marginTop: 6,
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: FONT.bodySemi,
    textTransform: "uppercase",
  },
  emptyTitle: {
    marginTop: 4,
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FONT.heading,
    color: "#111827",
    textAlign: "center",
    letterSpacing: 0.2,
  },
  emptyBody: {
    marginTop: 8,
    fontSize: 13,
    fontFamily: FONT.body,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 280,
  },
  emptyBtn: {
    marginTop: 18,
    backgroundColor: LIME,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 180,
    justifyContent: "center",
  },
  emptySecondaryBtn: {
    marginTop: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    minWidth: 180,
    alignItems: "center",
  },
  emptyBtnText: {
    fontSize: 14,
    fontFamily: FONT.bodyBold,
    color: "#111827",
  },
  emptySecondaryText: {
    fontSize: 14,
    fontFamily: FONT.bodySemi,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
  },
  skeletonCircle: {},
});
