import { Feather, Ionicons } from "@expo/vector-icons";
import { useState, useCallback, useRef, useEffect } from "react";
import {
  ActivityIndicator,
  Animated,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  TextInput,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useInvitations } from "@/hooks/useInvitations";
import { useTournamentInvites } from "@/hooks/useTournamentInvites";
import { useMyTournaments } from "@/hooks/useMyTournaments";
import TournamentInviteSheet from "@/components/tournament/TournamentInviteSheet";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useRefresh } from "@/hooks/useRefresh";
import { invitationParamsFromRecord, openTeamInvitation } from "@/lib/openTeamInvitation";
import { resolveTournamentSportIcon } from "@/lib/tournamentSportIcon";
import { logoRequireMap } from "@/app/team/tabs/helpers";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";

const INVITATIONS_EMPTY_ICON = require("../../assets/images/invitations-empty-3d.png");
const LIME = "#9AEA62";

const FORMAT_BADGE = {
  round_robin: { label: "RR", bg: "rgba(154,234,98,0.2)", text: "#166534" },
  knockout: { label: "KO", bg: "rgba(245,158,11,0.2)", text: "#B45309" },
  hybrid: { label: "HY", bg: "rgba(17,24,39,0.1)", text: "#374151" },
};

/** Sport-specific 3D mark + format chip — unique per tournament, not a shared trophy. */
function TournamentMark({ sport, format, isDark, size = 52 }) {
  const icon = resolveTournamentSportIcon(sport);
  const badge = FORMAT_BADGE[format] || null;
  const disc = isDark ? "#1C1C1F" : "#111827";

  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: disc,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <ExpoImage
          source={icon}
          style={{ width: size * 0.72, height: size * 0.86 }}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={0}
        />
      </View>
      {badge ? (
        <View
          style={{
            position: "absolute",
            right: -2,
            bottom: -2,
            minWidth: 22,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 6,
            backgroundColor: isDark ? "#16161A" : "#FFFFFF",
            borderWidth: 1,
            borderColor: isDark ? "#2A2A2E" : "#E5E7EB",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontFamily: FONT.bodyBold,
              fontSize: 8,
              letterSpacing: 0.3,
              color: isDark && badge.label === "RR" ? LIME : badge.text,
            }}
          >
            {badge.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const FONT = {
  heading: fonts.oswaldBold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
  bodySemi: fonts.semiBold,
  bodyBold: fonts.bold,
};

const FORMAT_LABEL = {
  round_robin: "Round Robin",
  knockout: "Knockout",
  hybrid: "League + Playoffs",
};

function InvitationsSkeleton({ isDark, T }) {
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 750, useNativeDriver: true }),
      ]),
    ).start();
  }, [pulse]);

  const bone = isDark ? "#2A2A2E" : "#E2E8F0";
  const B = ({ w, h = 12, r = 6 }) => (
    <Animated.View
      style={{ opacity: pulse, width: w, height: h, borderRadius: r, backgroundColor: bone }}
    />
  );

  return (
    <View style={{ gap: 12 }}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={[
            S.card,
            {
              backgroundColor: T.surface,
              borderColor: T.border,
              shadowOpacity: isDark ? 0 : 0.05,
              elevation: isDark ? 0 : 2,
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 14 }}>
            <Animated.View
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                backgroundColor: bone,
                opacity: pulse,
              }}
            />
            <View style={{ flex: 1, gap: 8 }}>
              <B w={150} h={15} r={7} />
              <B w={110} h={10} r={5} />
            </View>
          </View>
          <View style={{ gap: 6, marginBottom: 14 }}>
            <B w="80%" h={9} r={4} />
            <B w="60%" h={9} r={4} />
          </View>
          <Animated.View
            style={{ height: 40, borderRadius: 12, backgroundColor: bone, opacity: pulse }}
          />
        </View>
      ))}
    </View>
  );
}

function SectionLabel({ label, actionLabel, onAction, T, isDark }) {
  return (
    <View style={S.sectionLabelRow}>
      <Text style={[S.sectionLabel, { color: T.textMuted }]}>{label}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text style={[S.sectionAction, { color: isDark ? LIME : "#111827" }]}>
            {actionLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function InvitationsEmpty({ search, isSignedIn, T, isDark, onBrowseTeams, onClearSearch }) {
  if (!isSignedIn) {
    return (
      <View style={[S.emptyCard, { backgroundColor: T.surface, borderColor: T.border }]}>
        <View style={[S.emptyIconBadge, { backgroundColor: "rgba(154,234,98,0.16)" }]}>
          <Ionicons name="lock-closed-outline" size={24} color={LIME} />
        </View>
        <Text style={[S.emptyTitle, { color: T.text }]}>Sign in to see invitations</Text>
        <Text style={[S.emptyBody, { color: T.textDim }]}>
          Team and tournament invites will show up here once you’re signed in.
        </Text>
      </View>
    );
  }

  if (search) {
    return (
      <View style={[S.emptyCard, { backgroundColor: T.surface, borderColor: T.border }]}>
        <View style={[S.emptyIconBadge, { backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6" }]}>
          <Ionicons name="search-outline" size={24} color={T.iconMuted} />
        </View>
        <Text style={[S.emptyTitle, { color: T.text }]}>No matches</Text>
        <Text style={[S.emptyBody, { color: T.textDim }]}>
          Nothing matched “{search}”. Try another team, sport, or tournament.
        </Text>
        <TouchableOpacity
          onPress={onClearSearch}
          style={[S.emptySecondaryBtn, { borderColor: T.border }]}
          activeOpacity={0.85}
        >
          <Text style={[S.emptySecondaryText, { color: T.text }]}>Clear search</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[S.emptyCard, { backgroundColor: T.surface, borderColor: T.border }]}>
      <ExpoImage
        source={INVITATIONS_EMPTY_ICON}
        style={S.emptyArt}
        contentFit="contain"
        cachePolicy="memory-disk"
        transition={0}
      />
      <Text style={[S.emptyEyebrow, { color: T.textMuted }]}>INBOX</Text>
      <Text style={[S.emptyTitle, { color: T.text }]}>No invitations yet</Text>
      <Text style={[S.emptyBody, { color: T.textDim }]}>
        When a coach or organiser invites you, it’ll land here ready to accept.
      </Text>
      <TouchableOpacity onPress={onBrowseTeams} style={S.emptyPrimaryBtn} activeOpacity={0.85}>
        <Ionicons name="people-outline" size={16} color="#111827" />
        <Text style={S.emptyPrimaryText}>Browse teams</Text>
      </TouchableOpacity>
    </View>
  );
}

const resolveInvitationLogoSource = (teamLogo) => {
  if (!teamLogo || typeof teamLogo !== "string") return null;
  const mappedLogo = logoRequireMap[teamLogo];
  if (mappedLogo) return mappedLogo;
  if (/^https?:\/\//i.test(teamLogo)) return { uri: teamLogo };
  return null;
};

const formatCoachName = (coachName) => {
  if (typeof coachName !== "string") return "A Coach";
  const trimmedCoachName = coachName.trim();
  return trimmedCoachName || "A Coach";
};

const MobileInvitations = () => {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const searchTimer = useRef(null);
  const [dismissingId, setDismissingId] = useState(null);
  const [acceptingId, setAcceptingId] = useState(null);
  const [activeInviteId, setActiveInviteId] = useState(null);
  const { isSignedIn } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const router = useRouter();
  const {
    invitations,
    isLoading,
    fetchInvitations,
    dismissInvitation,
  } = useInvitations();
  const {
    invites: tournamentInvites,
    isLoading: tournamentLoading,
    fetchInvites: fetchTournamentInvites,
  } = useTournamentInvites();
  const {
    tournaments: myTournaments,
    isLoading: myTournamentsLoading,
    fetchTournaments: fetchMyTournaments,
  } = useMyTournaments();
  const { refreshing, onRefresh } = useRefresh(async () => {
    await Promise.all([
      fetchInvitations({ force: true }),
      fetchTournamentInvites({ force: true }),
      fetchMyTournaments({ force: true }),
    ]);
  });

  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) {
        fetchInvitations();
        fetchTournamentInvites();
        fetchMyTournaments();
      }
    }, [isSignedIn, fetchInvitations, fetchTournamentInvites, fetchMyTournaments]),
  );

  const filteredTournamentInvites = tournamentInvites.filter((inv) => {
    const q = searchInput.toLowerCase();
    return (
      (inv.tournamentName || "").toLowerCase().includes(q) ||
      (inv.teamName || "").toLowerCase().includes(q) ||
      (inv.tournamentSport || "").toLowerCase().includes(q)
    );
  });

  const filteredMyTournaments = myTournaments.filter((t) => {
    const q = searchInput.toLowerCase();
    return (t.name || "").toLowerCase().includes(q) || (t.sport || "").toLowerCase().includes(q);
  });

  const filteredInvitations = invitations.filter((inv) => {
    const q = searchInput.toLowerCase();
    return (
      (inv.teamName || "").toLowerCase().includes(q) ||
      (inv.sport || "").toLowerCase().includes(q)
    );
  });

  const handleSearchChange = (text) => {
    setSearchInput(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setSearch(text), 300);
  };

  const clearSearch = () => {
    setSearchInput("");
    setSearch("");
    if (searchTimer.current) clearTimeout(searchTimer.current);
  };

  const isInactive = (invitation) =>
    invitation.isRemoved ||
    invitation.isRevoked ||
    invitation.isExpired ||
    invitation.isActive === false ||
    invitation.teamDeleted ||
    (!invitation.canAccept && !invitation.isAccepted);

  const getOverlayMessage = (invitation) => {
    if (invitation.teamDeleted) return "Team has been deleted or not found";
    if (invitation.isRemoved) return "You have been removed from this team";
    if (invitation.isActive === false) return "You have been removed from this team";
    if (invitation.isRevoked) return "This invitation has been revoked";
    if (invitation.isExpired) return "This invitation has expired";
    if (!invitation.canAccept && !invitation.isAccepted) return "This invitation is no longer valid";
    return null;
  };

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const handleDismiss = async (invitationId) => {
    setDismissingId(invitationId);
    try {
      await dismissInvitation(invitationId);
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to dismiss invitation");
    } finally {
      setDismissingId(null);
    }
  };

  const confirmDismiss = (invitation) => {
    const isAcceptedMembership = invitation.isAccepted;
    Alert.alert(
      isAcceptedMembership ? "Remove From List" : "Delete Invitation",
      isAcceptedMembership
        ? `Remove ${invitation.teamName} from invitations? You will still stay on the team.`
        : `Are you sure you want to delete invitation from ${invitation.teamName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: isAcceptedMembership ? "Remove" : "Delete",
          style: "destructive",
          onPress: () => handleDismiss(invitation.invitationId),
        },
      ],
    );
  };

  const handleViewInvitation = async (invitation) => {
    if (isInactive(invitation)) return;
    if (acceptingId) return;

    if (!invitation.isAccepted) {
      router.push({
        pathname: "/invitation-rsvp",
        params: {
          ...invitationParamsFromRecord(invitation),
          backTo: "/(tabs)/invitations",
        },
      });
      return;
    }

    setAcceptingId(invitation.invitationId);
    try {
      await openTeamInvitation(router, invitation, { backTo: "/(tabs)/invitations" });
      fetchInvitations({ force: true });
    } catch (err) {
      Alert.alert(
        "Error",
        err.response?.data?.message || err.message || "Failed to open invitation",
      );
    } finally {
      setAcceptingId(null);
    }
  };

  const sortedInvitations = [...filteredInvitations].sort(
    (a, b) => (isInactive(a) ? 1 : 0) - (isInactive(b) ? 1 : 0),
  );

  const isBootLoading = isLoading || tournamentLoading || myTournamentsLoading;
  const isEmpty =
    sortedInvitations.length === 0 &&
    filteredTournamentInvites.length === 0 &&
    filteredMyTournaments.length === 0;

  const pendingCount = sortedInvitations.filter((inv) => !isInactive(inv) && !inv.isAccepted).length
    + filteredTournamentInvites.length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: T.bg }} edges={["top"]}>
      <StatusBar barStyle={T.statusBar} />
      <View style={[S.screen, { backgroundColor: T.bg }]}>
        <View style={S.header}>
          <View style={{ flex: 1 }}>
            <Text style={[S.headerTitle, { color: T.text }]}>Invitations</Text>
            <Text style={[S.headerSubtitle, { color: T.textDim }]}>
              {pendingCount > 0
                ? `${pendingCount} pending invite${pendingCount === 1 ? "" : "s"}`
                : "Team and tournament invites"}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              fetchInvitations({ force: true });
              fetchTournamentInvites({ force: true });
              fetchMyTournaments({ force: true });
            }}
            style={[S.refreshBtn, { backgroundColor: T.surface, borderColor: T.border }]}
            accessibilityLabel="Refresh invitations"
            activeOpacity={0.85}
          >
            <Ionicons name="refresh" size={18} color={T.text} />
          </TouchableOpacity>
        </View>

        <View style={S.toolbar}>
          <View
            style={[
              S.searchBar,
              { backgroundColor: T.inputBg, borderColor: T.inputBorder },
            ]}
          >
            <Ionicons name="search" size={18} color={T.iconMuted} />
            <TextInput
              placeholder="Search invites & tournaments"
              placeholderTextColor={T.textMuted}
              style={[S.searchInput, { color: T.text }]}
              value={searchInput}
              onChangeText={handleSearchChange}
            />
            {searchInput.length > 0 ? (
              <TouchableOpacity onPress={clearSearch} hitSlop={10}>
                <Ionicons name="close-circle" size={18} color={T.iconMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={() =>
              router.push({ pathname: "/tournament", params: { backTo: "/(tabs)/invitations" } })
            }
            style={S.trophyBtn}
            accessibilityLabel="All tournaments"
            activeOpacity={0.85}
          >
            <Ionicons name="trophy" size={20} color={LIME} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={S.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[T.refresh]}
              tintColor={T.refresh}
            />
          }
        >
          {isBootLoading ? (
            <InvitationsSkeleton isDark={isDark} T={T} />
          ) : isEmpty ? (
            <InvitationsEmpty
              search={searchInput.trim()}
              isSignedIn={isSignedIn}
              T={T}
              isDark={isDark}
              onBrowseTeams={() => router.push("/(tabs)/teams")}
              onClearSearch={clearSearch}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {filteredMyTournaments.length > 0 ? (
                <>
                  <SectionLabel
                    label="My tournaments"
                    actionLabel="View all"
                    onAction={() =>
                      router.push({
                        pathname: "/tournament",
                        params: { backTo: "/(tabs)/invitations" },
                      })
                    }
                    T={T}
                    isDark={isDark}
                  />
                  {filteredMyTournaments.map((t) => (
                    <TouchableOpacity
                      key={t._id}
                      onPress={() =>
                        router.push({
                          pathname: `/tournament/${t._id}`,
                          params: { backTo: "/(tabs)/invitations" },
                        })
                      }
                      activeOpacity={0.85}
                      style={[
                        S.card,
                        {
                          backgroundColor: T.surface,
                          borderColor: T.border,
                          shadowOpacity: isDark ? 0 : 0.05,
                          elevation: isDark ? 0 : 2,
                        },
                      ]}
                    >
                      <View style={S.row}>
                        <TournamentMark
                          sport={t.sport}
                          format={t.format}
                          isDark={isDark}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[S.cardTitle, { color: T.text }]} numberOfLines={1}>
                            {t.name}
                          </Text>
                          <Text style={[S.cardMeta, { color: T.textDim }]}>
                            {[t.sport, FORMAT_LABEL[t.format] || t.format, `${t.teams?.length || 0} teams`]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                        </View>
                        <View
                          style={[
                            S.chevronBadge,
                            { backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6" },
                          ]}
                        >
                          <Ionicons name="chevron-forward" size={16} color={T.iconMuted} />
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))}
                </>
              ) : null}

              {filteredTournamentInvites.length > 0 ? (
                <>
                  <SectionLabel
                    label="Tournament invites"
                    T={T}
                    isDark={isDark}
                  />
                  {filteredTournamentInvites.map((inv) => (
                    <TouchableOpacity
                      key={inv._id}
                      onPress={() => setActiveInviteId(inv._id)}
                      activeOpacity={0.85}
                      style={[
                        S.card,
                        {
                          backgroundColor: T.surface,
                          borderColor: isDark ? "rgba(245,158,11,0.35)" : "#FDE68A",
                          shadowOpacity: isDark ? 0 : 0.05,
                          elevation: isDark ? 0 : 2,
                        },
                      ]}
                    >
                      <View style={[S.row, { alignItems: "flex-start" }]}>
                        <TournamentMark
                          sport={inv.tournamentSport}
                          format={inv.tournamentFormat}
                          isDark={isDark}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={S.titleChipRow}>
                            <Text style={[S.cardTitle, { color: T.text, flexShrink: 1 }]} numberOfLines={1}>
                              {inv.tournamentName}
                            </Text>
                            <View style={S.amberChip}>
                              <Text style={[S.chipText, { color: isDark ? "#FBBF24" : "#B45309" }]}>
                                Invite
                              </Text>
                            </View>
                          </View>
                          <Text style={[S.cardMeta, { color: T.textDim, marginTop: 4 }]}>
                            {[
                              inv.tournamentSport,
                              FORMAT_LABEL[inv.tournamentFormat] || inv.tournamentFormat,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                          <Text style={[S.detailLine, { color: T.text, marginTop: 8 }]}>
                            <Text style={{ fontFamily: FONT.bodySemi }}>Your team: </Text>
                            {inv.teamName}
                          </Text>
                          {inv.message ? (
                            <Text
                              style={[S.quote, { color: T.textMuted }]}
                              numberOfLines={2}
                            >
                              “{inv.message}”
                            </Text>
                          ) : null}
                          <View style={S.ctaChip}>
                            <Text style={S.ctaChipText}>Tap to review & accept</Text>
                          </View>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))}
                </>
              ) : null}

              {sortedInvitations.length > 0 ? (
                <SectionLabel
                  label="Team invites"
                  T={T}
                  isDark={isDark}
                />
              ) : null}

              {sortedInvitations.map((invitation) => {
                const inactive = isInactive(invitation);
                const overlayMessage = getOverlayMessage(invitation);
                const isDismissing = dismissingId === invitation.invitationId;
                const isAccepting = acceptingId === invitation.invitationId;
                const invitationTeamName = invitation.teamName || "Team Invitation";
                const invitationTeamLogo = resolveInvitationLogoSource(
                  invitation.teamLogo || invitation.teamlogo,
                );
                const invitationCoachName = formatCoachName(invitation.inviterName);
                const isManager = invitation.playerRole === "manager";

                return (
                  <TouchableOpacity
                    key={invitation.invitationId}
                    onPress={() => handleViewInvitation(invitation)}
                    activeOpacity={inactive ? 1 : 0.85}
                    disabled={isAccepting}
                    style={[
                      S.card,
                      {
                        position: "relative",
                        overflow: "hidden",
                        backgroundColor: inactive ? (isDark ? "#111113" : "#111827") : T.surface,
                        borderColor: inactive
                          ? "transparent"
                          : T.border,
                        shadowOpacity: isDark || inactive ? 0 : 0.05,
                        elevation: isDark || inactive ? 0 : 2,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() => confirmDismiss(invitation)}
                      disabled={isDismissing}
                      style={[
                        S.dismissBtn,
                        { backgroundColor: isDismissing ? "#4B5563" : "rgba(0,0,0,0.18)" },
                      ]}
                      hitSlop={6}
                    >
                      {isDismissing ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Feather name="trash-2" size={15} color="#F87171" />
                      )}
                    </TouchableOpacity>

                    {inactive ? (
                      <View style={S.inactiveOverlay}>
                        <View style={S.inactiveIcon}>
                          <Feather
                            name={invitation.teamDeleted ? "trash-2" : "alert-triangle"}
                            size={18}
                            color="#F87171"
                          />
                        </View>
                        <Text style={S.inactiveTitle}>{overlayMessage}</Text>
                        <Text style={S.inactiveSub}>{invitationTeamName}</Text>
                      </View>
                    ) : null}

                    <View style={{ opacity: inactive ? 0.35 : 1 }}>
                      <View style={[S.row, { alignItems: "flex-start" }]}>
                        <View
                          style={[
                            S.avatar,
                            { backgroundColor: isDark ? T.surfaceAlt : "#E5E7EB" },
                          ]}
                        >
                          {invitationTeamLogo ? (
                            <Image
                              source={invitationTeamLogo}
                              style={S.avatarImg}
                              resizeMode="cover"
                            />
                          ) : (
                            <Text style={[S.avatarLetter, { color: T.text }]}>
                              {invitationTeamName.charAt(0) || "T"}
                            </Text>
                          )}
                        </View>

                        <View style={{ flex: 1, paddingRight: 28, minWidth: 0 }}>
                          <View style={S.titleChipRow}>
                            <Text
                              style={[S.cardTitle, { color: inactive ? "#fff" : T.text, flexShrink: 1 }]}
                              numberOfLines={1}
                            >
                              {invitationTeamName}
                            </Text>
                            <View
                              style={[
                                S.roleChip,
                                {
                                  backgroundColor: isManager
                                    ? "rgba(17,24,39,0.08)"
                                    : "rgba(154,234,98,0.18)",
                                  borderColor: isManager
                                    ? "rgba(17,24,39,0.15)"
                                    : "rgba(154,234,98,0.35)",
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  S.chipText,
                                  {
                                    color: isManager
                                      ? isDark
                                        ? "#E5E7EB"
                                        : "#374151"
                                      : isDark
                                        ? LIME
                                        : "#166534",
                                  },
                                ]}
                              >
                                {isManager ? "Manager" : "Player"}
                              </Text>
                            </View>
                          </View>

                          <View style={S.metaRow}>
                            {invitation.sport ? (
                              <View style={S.metaItem}>
                                <Feather name="activity" size={12} color={T.iconMuted} />
                                <Text
                                  style={[
                                    S.metaText,
                                    { color: inactive ? "#E5E7EB" : T.textDim },
                                  ]}
                                >
                                  {invitation.sport}
                                </Text>
                              </View>
                            ) : null}
                            {invitation.season ? (
                              <View style={S.metaItem}>
                                <Feather name="users" size={12} color={T.iconMuted} />
                                <Text
                                  style={[
                                    S.metaText,
                                    { color: inactive ? "#E5E7EB" : T.textDim },
                                  ]}
                                >
                                  {invitation.season}
                                </Text>
                              </View>
                            ) : null}
                            {invitation.location ? (
                              <View style={S.metaItem}>
                                <Feather name="map-pin" size={12} color={T.iconMuted} />
                                <Text
                                  style={[
                                    S.metaText,
                                    { color: inactive ? "#E5E7EB" : T.textDim },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {invitation.location}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text
                            style={[
                              S.detailLine,
                              { color: inactive ? "#E5E7EB" : T.text, marginTop: 8 },
                            ]}
                          >
                            <Text style={{ fontFamily: FONT.bodySemi }}>As: </Text>
                            {invitation.playerName}
                            {invitation.playerPosition ? ` · ${invitation.playerPosition}` : ""}
                            {invitation.playerJerseyNumber
                              ? ` · #${invitation.playerJerseyNumber}`
                              : ""}
                          </Text>

                          <Text style={[S.coachLine, { color: T.textMuted }]}>
                            Coach ·{" "}
                            <Text
                              style={{
                                fontFamily: FONT.bodyBold,
                                color: inactive ? "#E5E7EB" : T.text,
                              }}
                            >
                              {invitationCoachName}
                            </Text>
                          </Text>

                          <View style={S.footerMeta}>
                            {invitation.email ? (
                              <View style={S.metaItem}>
                                <Feather name="mail" size={11} color={T.iconMuted} />
                                <Text style={[S.footerMetaText, { color: T.textMuted }]} numberOfLines={1}>
                                  {invitation.email}
                                </Text>
                              </View>
                            ) : null}
                            {invitation.expiresAt ? (
                              <Text
                                style={{
                                  fontFamily: FONT.bodySemi,
                                  fontSize: 11,
                                  color:
                                    new Date(invitation.expiresAt) > new Date()
                                      ? "#D97706"
                                      : "#F87171",
                                }}
                              >
                                Expires {formatDate(invitation.expiresAt)}
                              </Text>
                            ) : null}
                          </View>

                          {!inactive ? (
                            <View style={{ marginTop: 10 }}>
                              {isAccepting ? (
                                <View style={S.joiningChip}>
                                  <ActivityIndicator size={10} color="#166534" />
                                  <Text style={S.joiningText}>Joining team…</Text>
                                </View>
                              ) : (
                                <View
                                  style={[
                                    invitation.isAccepted ? S.acceptedChip : S.pendingChip,
                                  ]}
                                >
                                  <Text
                                    style={
                                      invitation.isAccepted
                                        ? S.acceptedChipText
                                        : S.pendingChipText
                                    }
                                  >
                                    {invitation.isAccepted
                                      ? "Accepted · Tap to view RSVP"
                                      : "Tap to accept & set availability"}
                                  </Text>
                                </View>
                              )}
                            </View>
                          ) : null}
                        </View>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>

      <TournamentInviteSheet
        visible={!!activeInviteId}
        inviteId={activeInviteId}
        backTo="/(tabs)/invitations"
        onClose={() => setActiveInviteId(null)}
        onAccepted={() => {
          fetchTournamentInvites({ force: true });
          fetchMyTournaments({ force: true });
        }}
      />
    </SafeAreaView>
  );
};

const S = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  headerTitle: {
    fontFamily: FONT.heading,
    fontSize: 30,
    letterSpacing: 0.3,
    lineHeight: 36,
  },
  headerSubtitle: {
    marginTop: 2,
    fontFamily: FONT.body,
    fontSize: 13,
    lineHeight: 18,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONT.bodyMedium,
    fontSize: 14,
    paddingVertical: 0,
  },
  trophyBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111827",
  },
  scrollContent: {
    paddingBottom: 110,
    paddingTop: 4,
  },
  sectionLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
    marginTop: 4,
  },
  sectionLabel: {
    fontFamily: FONT.bodyBold,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  sectionAction: {
    fontFamily: FONT.bodyBold,
    fontSize: 12,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    shadowColor: "#000",
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  chevronBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontFamily: FONT.bodyBold,
    fontSize: 16,
    letterSpacing: 0.1,
  },
  cardMeta: {
    fontFamily: FONT.body,
    fontSize: 12,
    marginTop: 2,
  },
  titleChipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  amberChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(245,158,11,0.18)",
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.28)",
  },
  roleChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FONT.bodySemi,
    fontSize: 10,
  },
  detailLine: {
    fontFamily: FONT.body,
    fontSize: 13,
  },
  quote: {
    fontFamily: FONT.body,
    fontSize: 12,
    fontStyle: "italic",
    marginTop: 8,
  },
  ctaChip: {
    marginTop: 10,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(154,234,98,0.18)",
    borderWidth: 1,
    borderColor: "rgba(154,234,98,0.35)",
  },
  ctaChipText: {
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    color: "#166534",
  },
  dismissBtn: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 50,
    width: 32,
    height: 32,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  inactiveOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.78)",
    zIndex: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    padding: 16,
  },
  inactiveIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(239,68,68,0.2)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  inactiveTitle: {
    color: "#fff",
    fontFamily: FONT.bodySemi,
    fontSize: 12,
    textAlign: "center",
  },
  inactiveSub: {
    marginTop: 4,
    fontSize: 12,
    color: "#9CA3AF",
    fontFamily: FONT.body,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: {
    width: "100%",
    height: "100%",
  },
  avatarLetter: {
    fontFamily: FONT.bodyBold,
    fontSize: 18,
    textTransform: "uppercase",
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 8,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
  },
  metaText: {
    fontFamily: FONT.body,
    fontSize: 12,
  },
  coachLine: {
    marginTop: 4,
    fontFamily: FONT.body,
    fontSize: 12,
  },
  footerMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  footerMetaText: {
    fontFamily: FONT.body,
    fontSize: 11,
    maxWidth: 180,
  },
  joiningChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(154,234,98,0.18)",
    borderWidth: 1,
    borderColor: "rgba(154,234,98,0.35)",
  },
  joiningText: {
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    color: "#166534",
  },
  pendingChip: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(245,158,11,0.16)",
    borderWidth: 1,
    borderColor: "rgba(245,158,11,0.28)",
  },
  pendingChipText: {
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    color: "#B45309",
  },
  acceptedChip: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(17,24,39,0.06)",
    borderWidth: 1,
    borderColor: "rgba(17,24,39,0.12)",
  },
  acceptedChipText: {
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    color: "#374151",
  },
  emptyCard: {
    marginTop: 24,
    borderRadius: 20,
    borderWidth: 1,
    paddingTop: 28,
    paddingBottom: 24,
    paddingHorizontal: 22,
    alignItems: "center",
  },
  emptyIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyArt: {
    width: 104,
    height: 104,
    marginBottom: 4,
  },
  emptyEyebrow: {
    marginTop: 4,
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    letterSpacing: 1.3,
  },
  emptyTitle: {
    marginTop: 4,
    fontFamily: FONT.heading,
    fontSize: 24,
    lineHeight: 30,
    textAlign: "center",
    letterSpacing: 0.2,
  },
  emptyBody: {
    marginTop: 8,
    fontFamily: FONT.body,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    maxWidth: 280,
  },
  emptyPrimaryBtn: {
    marginTop: 18,
    backgroundColor: LIME,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 18,
    minWidth: 200,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyPrimaryText: {
    fontFamily: FONT.bodyBold,
    fontSize: 14,
    color: "#111827",
  },
  emptySecondaryBtn: {
    marginTop: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 18,
    minWidth: 200,
    alignItems: "center",
  },
  emptySecondaryText: {
    fontFamily: FONT.bodySemi,
    fontSize: 14,
  },
});

export default MobileInvitations;
