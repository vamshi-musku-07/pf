import { Feather, Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { acceptInvitationAPI, dismissInvitationAPI } from "@/services/PlayerApi";
import { getTeamByIdAPI } from "@/services/TeamApi";
import { navigateToTeamOrTournament } from "@/lib/openTeamInvitation";
import { goBackTo, getBackToParam } from "@/lib/navigationBack";
import { logoRequireMap } from "@/app/team/tabs/helpers";

const resolveTeamLogoSource = (logo) => {
  if (!logo || typeof logo !== "string") return null;
  const trimmed = logo.trim();
  if (!trimmed) return null;
  if (logoRequireMap[trimmed]) return logoRequireMap[trimmed];
  if (/^(https?:|file:|data:|content:)/i.test(trimmed)) return { uri: trimmed };
  return null;
};

const sportColors = {
  Football: "#2382F2",
  Basketball: "#FF6518",
  Cricket: "#00B665",
  Baseball: "#E51733",
  Volleyball: "#2382F2",
  Tennis: "#16A34A",
  "Table Tennis": "#FF6518",
  Badminton: "#DE9444",
  Rugby: "#DE9444",
  Hockey: "#5B7180",
  Pickleball: "#00B665",
  Chess: "#8B6914",
};

const sportIcons = {
  Football: "football",
  Basketball: "basketball",
  Cricket: "tennisball",
  Tennis: "tennisball",
  default: "trophy",
};

function DetailRow({ icon, label, value, valueColor, isDark, divider, showDivider = true, badge }) {
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 11,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#F3F4F6",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name={icon} size={14} color={isDark ? "#9CA3AF" : "#6B7280"} />
          </View>
          <Text style={{ color: isDark ? "#9CA3AF" : "#6B7280", fontSize: 13.5, fontWeight: "500" }}>
            {label}
          </Text>
        </View>
        {badge ? (
          badge
        ) : (
          <Text
            numberOfLines={1}
            style={{
              color: valueColor || (isDark ? "#F5F5F7" : "#111827"),
              fontWeight: "700",
              fontSize: 13.5,
              maxWidth: "56%",
              textAlign: "right",
            }}
          >
            {value}
          </Text>
        )}
      </View>
      {showDivider ? <View style={{ height: 1, backgroundColor: divider }} /> : null}
    </>
  );
}

export default function InvitationRsvp() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const [accepting, setAccepting] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [teamDetails, setTeamDetails] = useState(null);

  const {
    invitationId,
    invitationToken,
    token,
    email,
    teamName: paramTeamName,
    teamLogo: paramTeamLogo,
    teamId,
    sport: paramSport,
    season: paramSeason,
    location: paramLocation,
    playerRole,
    playerName,
    playerPosition,
    playerJerseyNumber,
    invitedBy,
    isAccepted,
  } = params;

  const resolvedToken = invitationToken || token;

  useEffect(() => {
    let alive = true;
    if (!teamId) return;
    (async () => {
      try {
        const res = await getTeamByIdAPI(teamId);
        const data = res?.data || res?.team || res;
        if (alive && data && typeof data === "object") {
          setTeamDetails(data);
        }
      } catch {
        // Fallback cleanly to route params
      }
    })();
    return () => {
      alive = false;
    };
  }, [teamId]);

  const teamName = teamDetails?.teamName || paramTeamName || "Team";
  const sport = teamDetails?.sport || paramSport || "Sports";
  const season = teamDetails?.season || paramSeason || "";
  const ageGroup = teamDetails?.ageGroup || "";
  const location = teamDetails?.location || paramLocation || "";
  const rawTeamLogo =
    teamDetails?.teamlogo || teamDetails?.logo || teamDetails?.teamLogo || paramTeamLogo || "";
  const teamLogoSource = resolveTeamLogoSource(rawTeamLogo);
  const hostName =
    invitedBy ||
    teamDetails?.ownerName ||
    teamDetails?.createdBy?.name ||
    teamDetails?.owner?.name ||
    teamDetails?.creatorName ||
    "";
  const homeCourt = teamDetails?.homeCourt || null;
  const hasCourtDetails = Boolean(
    homeCourt &&
      (homeCourt.venueName ||
        homeCourt.courtName ||
        homeCourt.area ||
        homeCourt.city ||
        homeCourt.location ||
        homeCourt.date ||
        homeCourt.time),
  );
  const courtAreaCity = [homeCourt?.area, homeCourt?.city].filter(Boolean).join(", ");
  const courtLocationText = homeCourt?.location || courtAreaCity || location;
  const courtScheduleText = [homeCourt?.date, homeCourt?.time].filter(Boolean).join(" · ");

  const color = sportColors[sport] || "#00B665";
  const icon = sportIcons[sport] || sportIcons.default;
  const accepted = isAccepted === "true";

  const bg = isDark ? T.bg : "#F4F6F9";
  const cardBg = isDark ? T.surface : "#FFFFFF";
  const border = isDark ? T.border : "#E5E7EB";
  const divider = isDark ? "rgba(255,255,255,0.07)" : "#F3F4F6";
  const textPrimary = isDark ? T.text : "#081126";
  const textMuted = isDark ? T.textDim : "#6B7280";

  const mapQuery = [homeCourt?.venueName, courtLocationText].filter(Boolean).join(", ");

  const openInMaps = () => {
    if (!mapQuery) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
    Linking.openURL(url).catch(() => {
      Alert.alert("Maps unavailable", "Could not open the map on this device.");
    });
  };

  const MapButton = () => (
    <TouchableOpacity
      onPress={openInMaps}
      activeOpacity={0.85}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        marginTop: 12,
        paddingVertical: 11,
        borderRadius: 12,
        backgroundColor: "#000000",
      }}
    >
      <Ionicons name="map-outline" size={16} color="#FFFFFF" />
      <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 }}>View on Map</Text>
      <Ionicons name="open-outline" size={13} color="#FFFFFF" />
    </TouchableOpacity>
  );

  const handleAccept = async () => {
    if (!resolvedToken || !email) {
      Alert.alert("Error", "Invalid invitation — token or email missing.");
      return;
    }
    setAccepting(true);
    try {
      const result = await acceptInvitationAPI(resolvedToken, email);
      const joinedTeamId = result?.data?.teamId || teamId;
      if (joinedTeamId) {
        await navigateToTeamOrTournament(router, joinedTeamId, "/(tabs)/teams");
      } else {
        router.replace("/(tabs)/teams");
      }
    } catch (err) {
      const msg = err.response?.data?.message || err.message || "Failed to accept invitation";
      Alert.alert("Error", msg);
    } finally {
      setAccepting(false);
    }
  };

  const handleDecline = () => {
    if (!invitationId || declining) return;
    Alert.alert(
      "Decline Invitation",
      `Are you sure you want to decline the invitation to join ${teamName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Decline",
          style: "destructive",
          onPress: async () => {
            setDeclining(true);
            try {
              await dismissInvitationAPI(invitationId);
              goBackTo(router, getBackToParam(params) || "/(tabs)/invitations");
            } catch (err) {
              Alert.alert(
                "Error",
                err.response?.data?.message || err.message || "Failed to decline invitation",
              );
            } finally {
              setDeclining(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={["top"]}>
      {/* Top Bar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: border,
          backgroundColor: cardBg,
        }}
      >
        <TouchableOpacity
          onPress={() => goBackTo(router, getBackToParam(params))}
          hitSlop={10}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#F3F4F6",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="arrow-back" size={20} color={textPrimary} />
        </TouchableOpacity>
        <Text style={{ fontSize: 16, fontWeight: "800", color: textPrimary }}>
          Invitation Details
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Team Card */}
        <View
          style={{
            borderRadius: 22,
            overflow: "hidden",
            backgroundColor: cardBg,
            borderWidth: 1,
            borderColor: border,
            marginBottom: 14,
          }}
        >
          {homeCourt?.cover ? (
            <View style={{ height: 156, width: "100%", position: "relative" }}>
              <ExpoImage
                source={{ uri: homeCourt.cover }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
              <LinearGradient
                colors={["rgba(8,17,38,0.15)", "rgba(8,17,38,0.82)"]}
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  justifyContent: "space-between",
                  padding: 14,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={{
                      backgroundColor: "rgba(154,234,98,0.95)",
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 20,
                    }}
                  >
                    <Text style={{ color: "#081126", fontWeight: "800", fontSize: 11, letterSpacing: 0.4 }}>
                      {sport.toUpperCase()}
                    </Text>
                  </View>
                  {season ? (
                    <View
                      style={{
                        backgroundColor: "rgba(255,255,255,0.18)",
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 20,
                      }}
                    >
                      <Text style={{ color: "#FFFFFF", fontWeight: "600", fontSize: 11 }}>
                        {season}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {teamLogoSource ? (
                    <ExpoImage
                      source={teamLogoSource}
                      style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "#9AEA62", backgroundColor: "#FFFFFF" }}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 24,
                        backgroundColor: "rgba(255,255,255,0.16)",
                        borderWidth: 1.5,
                        borderColor: "rgba(255,255,255,0.35)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Ionicons name={icon} size={24} color="#9AEA62" />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 20, fontWeight: "900", color: "#FFFFFF", letterSpacing: 0.3 }}
                    >
                      {teamName}
                    </Text>
                    {hostName ? (
                      <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(255,255,255,0.85)", marginTop: 2 }}>
                        Invited by {hostName}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </LinearGradient>
            </View>
          ) : (
            <LinearGradient
              colors={isDark ? ["#111C38", "#0A1224"] : ["#081126", "#13244A"]}
              style={{ padding: 20 }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                {teamLogoSource ? (
                  <ExpoImage
                    source={teamLogoSource}
                    style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: "#9AEA62", backgroundColor: "#FFFFFF" }}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: 29,
                      backgroundColor: color + "28",
                      borderWidth: 1.5,
                      borderColor: "#9AEA62",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name={icon} size={28} color="#9AEA62" />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 20, fontWeight: "900", color: "#FFFFFF", letterSpacing: 0.3 }}
                  >
                    {teamName}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                    <View
                      style={{
                        backgroundColor: "rgba(154,234,98,0.18)",
                        paddingHorizontal: 9,
                        paddingVertical: 3,
                        borderRadius: 12,
                      }}
                    >
                      <Text style={{ color: "#9AEA62", fontWeight: "700", fontSize: 11.5 }}>
                        {sport}
                      </Text>
                    </View>
                    {season ? (
                      <View
                        style={{
                          backgroundColor: "rgba(255,255,255,0.12)",
                          paddingHorizontal: 9,
                          paddingVertical: 3,
                          borderRadius: 12,
                        }}
                      >
                        <Text style={{ color: "#E5E7EB", fontWeight: "600", fontSize: 11.5 }}>
                          {season}
                        </Text>
                      </View>
                    ) : null}
                    {ageGroup ? (
                      <View
                        style={{
                          backgroundColor: "rgba(255,255,255,0.12)",
                          paddingHorizontal: 9,
                          paddingVertical: 3,
                          borderRadius: 12,
                        }}
                      >
                        <Text style={{ color: "#E5E7EB", fontWeight: "600", fontSize: 11.5 }}>
                          {ageGroup}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>
              {hostName ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 14,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderTopColor: "rgba(255,255,255,0.1)",
                  }}
                >
                  <Ionicons name="person-circle-outline" size={16} color="#9AEA62" />
                  <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 13 }}>
                    Invited by <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{hostName}</Text>
                  </Text>
                </View>
              ) : null}
            </LinearGradient>
          )}
        </View>

        {/* Court Details Card (no QR, no booking ID) */}
        {hasCourtDetails ? (
          <View
            style={{
              backgroundColor: cardBg,
              borderRadius: 18,
              padding: 16,
              marginBottom: 14,
              borderWidth: 1,
              borderColor: isDark ? "rgba(0,182,101,0.32)" : "#D1FAE5",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Ionicons name="location" size={15} color="#00B665" />
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "800",
                    color: "#00B665",
                    textTransform: "uppercase",
                    letterSpacing: 1,
                  }}
                >
                  Court Details
                </Text>
              </View>
              {homeCourt?.sport ? (
                <View
                  style={{
                    backgroundColor: isDark ? "rgba(0,182,101,0.16)" : "#ECFDF5",
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 10,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: "#00B665" }}>
                    {homeCourt.sport}
                  </Text>
                </View>
              ) : null}
            </View>

            {homeCourt?.venueName ? (
              <DetailRow
                icon="home"
                label="Venue"
                value={homeCourt.venueName}
                isDark={isDark}
                divider={divider}
                showDivider={Boolean(homeCourt?.courtName || courtScheduleText || courtLocationText)}
              />
            ) : null}

            {homeCourt?.courtName ? (
              <DetailRow
                icon="grid"
                label="Court"
                value={homeCourt.courtName}
                isDark={isDark}
                divider={divider}
                showDivider={Boolean(courtScheduleText || courtLocationText)}
              />
            ) : null}

            {courtScheduleText ? (
              <DetailRow
                icon="calendar"
                label="Date & Time"
                value={courtScheduleText}
                isDark={isDark}
                divider={divider}
                showDivider={Boolean(courtLocationText)}
              />
            ) : null}

            {courtLocationText ? (
              <>
                <DetailRow
                  icon="map-pin"
                  label="Location"
                  value={courtLocationText}
                  isDark={isDark}
                  divider={divider}
                  showDivider={false}
                />
                <MapButton />
              </>
            ) : null}
          </View>
        ) : location ? (
          <View
            style={{
              backgroundColor: cardBg,
              borderRadius: 18,
              padding: 16,
              marginBottom: 14,
              borderWidth: 1,
              borderColor: border,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "800",
                color: textMuted,
                textTransform: "uppercase",
                letterSpacing: 1,
                marginBottom: 4,
              }}
            >
              Venue Location
            </Text>
            <DetailRow
              icon="map-pin"
              label="Location"
              value={location}
              isDark={isDark}
              divider={divider}
              showDivider={false}
            />
            <MapButton />
          </View>
        ) : null}

        {/* Your Invitation Details Card */}
        <View
          style={{
            backgroundColor: cardBg,
            borderRadius: 18,
            padding: 16,
            marginBottom: 14,
            borderWidth: 1,
            borderColor: border,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: "800",
              color: textMuted,
              textTransform: "uppercase",
              letterSpacing: 1,
              marginBottom: 4,
            }}
          >
            Your Details
          </Text>

          <DetailRow
            icon="user"
            label="Name"
            value={playerName || "—"}
            isDark={isDark}
            divider={divider}
          />

          <DetailRow
            icon="shield"
            label="Role"
            isDark={isDark}
            divider={divider}
            showDivider={Boolean(playerPosition || playerJerseyNumber || email)}
            badge={
              <View
                style={{
                  backgroundColor: playerRole === "manager" ? "#EDE9FE" : "#DCFCE7",
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 10,
                }}
              >
                <Text
                  style={{
                    color: playerRole === "manager" ? "#7C3AED" : "#16A34A",
                    fontWeight: "700",
                    fontSize: 12.5,
                    textTransform: "capitalize",
                  }}
                >
                  {playerRole || "Player"}
                </Text>
              </View>
            }
          />

          {playerPosition ? (
            <DetailRow
              icon="target"
              label="Position"
              value={playerPosition}
              isDark={isDark}
              divider={divider}
              showDivider={Boolean(playerJerseyNumber || email)}
            />
          ) : null}

          {playerJerseyNumber ? (
            <DetailRow
              icon="hash"
              label="Jersey #"
              value={`#${playerJerseyNumber}`}
              isDark={isDark}
              divider={divider}
              showDivider={Boolean(email)}
            />
          ) : null}

          {email ? (
            <DetailRow
              icon="mail"
              label="Email"
              value={email}
              isDark={isDark}
              divider={divider}
              showDivider={false}
            />
          ) : null}
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(16, insets.bottom + 8),
          backgroundColor: cardBg,
          borderTopWidth: 1,
          borderTopColor: border,
        }}
      >
        {accepted ? (
          <TouchableOpacity
            onPress={() => {
              if (teamId) {
                router.replace({ pathname: `/team/${teamId}`, params: { initialTab: "HOME" } });
              } else {
                router.replace("/(tabs)/teams");
              }
            }}
            activeOpacity={0.85}
            style={{
              backgroundColor: "#081126",
              borderRadius: 16,
              paddingVertical: 15,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 8,
            }}
          >
            <Ionicons name="checkmark-circle" size={18} color="#9AEA62" />
            <Text style={{ color: "#9AEA62", fontWeight: "800", fontSize: 15 }}>
              Already Joined · Go to Team
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            {invitationId ? (
              <TouchableOpacity
                onPress={handleDecline}
                disabled={accepting || declining}
                activeOpacity={0.82}
                style={{
                  flex: 1,
                  borderRadius: 15,
                  paddingVertical: 15,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: isDark ? "rgba(239,68,68,0.4)" : "#FCA5A5",
                  backgroundColor: isDark ? "rgba(239,68,68,0.1)" : "#FEF2F2",
                  opacity: accepting || declining ? 0.6 : 1,
                }}
              >
                {declining ? (
                  <ActivityIndicator color="#EF4444" size="small" />
                ) : (
                  <Text style={{ color: "#EF4444", fontWeight: "800", fontSize: 15 }}>
                    Decline
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={handleAccept}
              disabled={accepting || declining}
              activeOpacity={0.88}
              style={{
                flex: 1.6,
                backgroundColor: isDark ? "#9AEA62" : "#081126",
                borderRadius: 15,
                paddingVertical: 15,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 8,
                opacity: accepting || declining ? 0.7 : 1,
              }}
            >
              {accepting ? (
                <ActivityIndicator color={isDark ? "#081126" : "#FFFFFF"} size="small" />
              ) : (
                <Ionicons name="checkmark-circle" size={19} color={isDark ? "#081126" : "#9AEA62"} />
              )}
              <Text style={{ color: isDark ? "#081126" : "#FFFFFF", fontWeight: "800", fontSize: 15 }}>
                {accepting ? "Joining…" : "Accept Invitation"}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
