import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTeamByCodeAPI, getTeamByIdAPI } from "@/services/TeamApi";
import { getPlayersByTeamAPI } from "@/services/PlayerApi";
import { getUsersByIdsAPI } from "@/services/AuthApi";
import { copyTeamCode, shareTeamCode } from "@/lib/teamCode";
import { LIME, NAVY, sportDisplayName, sportIconSource, teamLogoSource } from "./opponentUi";

/**
 * mode="members" (View team): popup showing the team header + players/members list with host.
 * mode="challenge" (Challenge): team details + "Challenge as" picker and Challenge button.
 */
export default function TeamPreviewSheet({ visible, onClose, target, challenge, mode = "challenge", colors, backTo = "/(tabs)/posts" }) {
  const { TEXT, MUTED, BORDER, INPUT_BG, POST_BG } = colors;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const [team, setTeam] = useState(null);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [host, setHost] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const isMembersMode = mode === "members";
  const teamId = String(target?.teamId || "");
  const code = target?.teamCode || "";

  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    setPickerOpen(false);
    if (!isMembersMode) challenge?.load();
    setLoadingTeam(true);
    setHost(null);
    const req = teamId ? getTeamByIdAPI(teamId) : code ? getTeamByCodeAPI(code) : Promise.resolve(null);
    req
      .then((res) => {
        const loaded = res?.data || res?.team || null;
        if (alive) setTeam(loaded);
        const ownerId = String(loaded?.createdBy || "");
        if (isMembersMode && ownerId) {
          getUsersByIdsAPI([ownerId])
            .then((uRes) => {
              const found =
                uRes?.[ownerId] ||
                uRes?.data?.[ownerId] ||
                (Array.isArray(uRes?.data) ? uRes.data[0] : Array.isArray(uRes) ? uRes[0] : null);
              if (alive && found) setHost(found);
            })
            .catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => alive && setLoadingTeam(false));

    if (isMembersMode && teamId) {
      setLoadingMembers(true);
      getPlayersByTeamAPI(teamId)
        .then((res) => {
          const raw = res?.data?.players || res?.data || res?.players || [];
          const list = Array.isArray(raw) ? raw.filter((p) => p && p.isActive !== false) : [];
          if (alive) setMembers(list);
        })
        .catch(() => {
          if (alive) setMembers([]);
        })
        .finally(() => alive && setLoadingMembers(false));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, teamId, code, isMembersMode]);

  const shown = { ...target, ...(team || {}) };
  shown.teamCode = shown.teamCode || code;
  const sport = shown.sport || target?.sport || "";
  const sportIcon = sportIconSource(sport);
  const hc = shown.homeCourt;
  const homeCourt = hc?.venueName ? [hc.venueName, hc.courtName].filter(Boolean).join(" · ") : [hc?.area, hc?.city].filter(Boolean).join(", ");
  const details = [
    shown.location ? { icon: "location-outline", text: shown.location } : null,
    homeCourt ? { icon: "home-outline", text: `Home court: ${homeCourt}` } : null,
    [shown.ageGroup, shown.teamType].filter(Boolean).length
      ? { icon: "people-outline", text: [shown.ageGroup, shown.teamType].filter(Boolean).join(" · ") }
      : null,
    shown.season ? { icon: "calendar-outline", text: `Season ${shown.season}` } : null,
  ].filter(Boolean);

  const c = challenge;
  const selected = c?.selected;

  const renderChallenge = () => {
    if (!c) return null;
    if (c.loading && !c.myTeams) {
      return <ActivityIndicator color={MUTED} style={{ marginVertical: 12 }} />;
    }
    if (c.loadError) {
      return (
        <TouchableOpacity onPress={() => c.load(true)} style={{ paddingVertical: 12, alignItems: "center" }}>
          <Text style={{ color: MUTED, fontSize: 13, fontWeight: "600" }}>Couldn't load your teams. Tap to retry.</Text>
        </TouchableOpacity>
      );
    }
    if (c.isOwnTarget) {
      return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 12, backgroundColor: INPUT_BG }}>
          <Ionicons name="shield-checkmark-outline" size={18} color={TEXT} />
          <Text style={{ color: TEXT, fontSize: 14, fontWeight: "700" }}>This is your team</Text>
        </View>
      );
    }
    if (!c.eligible.length) {
      return (
        <View style={{ gap: 10 }}>
          <Text style={{ color: MUTED, fontSize: 13 }}>
            You need a {sport ? sportDisplayName(sport) : ""} team to challenge {shown.teamName}.
          </Text>
          <TouchableOpacity
            onPress={() => {
              onClose();
              router.push({ pathname: "/(tabs)/CreateTeam", params: { backTo } });
            }}
            style={{ paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: LIME }}
          >
            <Text style={{ color: NAVY, fontSize: 14, fontWeight: "800" }}>Create a {sport ? sportDisplayName(sport) : ""} team</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={{ gap: 10 }}>
        <Text style={{ color: MUTED, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 }}>CHALLENGE AS</Text>
        <TouchableOpacity
          onPress={() => c.eligible.length > 1 && setPickerOpen((v) => !v)}
          disabled={Boolean(c.sentFrom)}
          activeOpacity={0.8}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: BORDER, backgroundColor: INPUT_BG }}
        >
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "#000", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            <Image source={teamLogoSource(selected)} style={{ width: 28, height: 28 }} resizeMode="contain" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: TEXT, fontSize: 15, fontWeight: "800" }} numberOfLines={1}>
              {selected?.teamName}
            </Text>
            <Text style={{ color: MUTED, fontSize: 12 }} numberOfLines={1}>
              {c.eligible.length > 1 ? `${c.eligible.length} of your teams can play · tap to switch` : "Your team"}
            </Text>
          </View>
          {c.eligible.length > 1 ? <Ionicons name={pickerOpen ? "chevron-up" : "chevron-down"} size={18} color={MUTED} /> : null}
        </TouchableOpacity>

        {pickerOpen
          ? c.eligible.map((t) => {
              const active = String(t._id) === String(selected?._id);
              return (
                <TouchableOpacity
                  key={String(t._id)}
                  onPress={() => {
                    c.setSelectedId(String(t._id));
                    setPickerOpen(false);
                  }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 4 }}
                >
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#000", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    <Image source={teamLogoSource(t)} style={{ width: 22, height: 22 }} resizeMode="contain" />
                  </View>
                  <Text style={{ color: TEXT, fontSize: 14, fontWeight: active ? "800" : "600", flex: 1 }} numberOfLines={1}>
                    {t.teamName}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={18} color={TEXT} /> : null}
                </TouchableOpacity>
              );
            })
          : null}

        <TouchableOpacity
          onPress={() => c.send(selected)}
          disabled={c.sending || Boolean(c.sentFrom) || !selected}
          accessibilityRole="button"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingVertical: 13,
            borderRadius: 12,
            backgroundColor: c.sentFrom ? "rgba(154,234,98,0.2)" : LIME,
          }}
        >
          {c.sending ? (
            <ActivityIndicator size="small" color={NAVY} />
          ) : (
            <Ionicons name={c.sentFrom ? "checkmark-circle" : "flash"} size={16} color={c.sentFrom ? "#3F6212" : NAVY} />
          )}
          <Text style={{ color: c.sentFrom ? "#3F6212" : NAVY, fontSize: 14, fontWeight: "800" }}>
            {c.sentFrom ? `Challenge sent from ${c.sentFrom}` : `Challenge ${shown.teamName}`}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessible={false} />
        <View style={{ backgroundColor: POST_BG, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "88%" }}>
          <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 20, paddingBottom: Math.max(insets.bottom, 16) + 12, gap: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#000", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                <Image source={teamLogoSource(shown)} style={{ width: 46, height: 46 }} resizeMode="contain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: TEXT, fontSize: 19, fontWeight: "800" }} numberOfLines={1}>
                  {shown.teamName || "Team"}
                </Text>
                {sport ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                    {sportIcon ? <Image source={sportIcon} style={{ width: 16, height: 16 }} resizeMode="contain" /> : null}
                    <Text style={{ color: TEXT, fontSize: 13, fontWeight: "700" }}>{sportDisplayName(sport)}</Text>
                  </View>
                ) : null}
              </View>
              <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={MUTED} />
              </TouchableOpacity>
            </View>

            {loadingTeam && !team ? <ActivityIndicator color={MUTED} /> : null}

            {isMembersMode ? (
              <View style={{ gap: 12 }}>
                {host ? (() => {
                  const hostId = String(host._id || host.id || shown.createdBy || "");
                  const hostName =
                    [host.firstName, host.lastName].filter(Boolean).join(" ").trim() ||
                    host.fullName ||
                    host.name ||
                    host.username ||
                    "Team Host";
                  const hostInitials = hostName.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("");
                  const hostAvatar = host.profilePicture || host.profileImage || host.avatar || host.imageUrl || "";
                  const hostSub = [host.username ? `@${host.username}` : null, host.role || "Team Owner"].filter(Boolean).join(" · ");
                  return (
                    <View style={{ gap: 8 }}>
                      <Text style={{ color: MUTED, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 }}>HOST</Text>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        disabled={!hostId}
                        onPress={() => {
                          onClose();
                          router.push({ pathname: `/user/${hostId}`, params: { backTo, name: hostName, avatar: hostAvatar } });
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          padding: 12,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: BORDER,
                          backgroundColor: INPUT_BG,
                        }}
                      >
                        {hostAvatar ? (
                          <Image source={{ uri: hostAvatar }} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: NAVY }} />
                        ) : (
                          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" }}>
                            <Text style={{ color: LIME, fontSize: 14, fontWeight: "800" }}>{hostInitials || "H"}</Text>
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Text style={{ color: TEXT, fontSize: 15, fontWeight: "800", flexShrink: 1 }} numberOfLines={1}>
                              {hostName}
                            </Text>
                            <View style={{ backgroundColor: LIME, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
                              <Text style={{ color: NAVY, fontSize: 10, fontWeight: "800" }}>HOST</Text>
                            </View>
                          </View>
                          {hostSub ? (
                            <Text style={{ color: MUTED, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                              {hostSub}
                            </Text>
                          ) : null}
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={MUTED} />
                      </TouchableOpacity>
                    </View>
                  );
                })() : null}

                <Text style={{ color: MUTED, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 }}>
                  TEAM MEMBERS ({members.length})
                </Text>
                {loadingMembers ? (
                  <ActivityIndicator color={MUTED} style={{ marginVertical: 16 }} />
                ) : members.length === 0 ? (
                  <View style={{ alignItems: "center", paddingVertical: 20, gap: 6 }}>
                    <Ionicons name="people-outline" size={30} color={MUTED} />
                    <Text style={{ color: MUTED, fontSize: 13 }}>No players listed yet</Text>
                  </View>
                ) : (
                  members.map((p, idx) => {
                    const name = [p.firstName, p.lastName].filter(Boolean).join(" ").trim() || p.name || "Player";
                    const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("");
                    const isHost =
                      p.role === "owner" ||
                      (shown.createdBy && String(p.userId || p.user?._id || "") === String(shown.createdBy));
                    const meta = [p.position, p.role && p.role !== "player" && p.role !== "owner" ? p.role : null]
                      .filter(Boolean)
                      .join(" · ");
                    const playerAvatar = p.profilePicture || p.playerimage || p.profileImage || p.avatar || "";
                    return (
                      <View
                        key={String(p._id || p.id || idx)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          padding: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: BORDER,
                          backgroundColor: INPUT_BG,
                        }}
                      >
                        {playerAvatar ? (
                          <Image
                            source={{ uri: playerAvatar }}
                            style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: NAVY }}
                          />
                        ) : (
                          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" }}>
                            <Text style={{ color: LIME, fontSize: 13, fontWeight: "800" }}>{initials || "P"}</Text>
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Text style={{ color: TEXT, fontSize: 14, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
                              {name}
                            </Text>
                            {isHost ? (
                              <View style={{ backgroundColor: LIME, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
                                <Text style={{ color: NAVY, fontSize: 10, fontWeight: "800" }}>HOST</Text>
                              </View>
                            ) : null}
                          </View>
                          {meta ? (
                            <Text style={{ color: MUTED, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                              {meta}
                            </Text>
                          ) : null}
                        </View>
                        {p.jerseyNumber != null && String(p.jerseyNumber).trim() !== "" ? (
                          <Text style={{ color: MUTED, fontSize: 12, fontWeight: "800" }}>#{p.jerseyNumber}</Text>
                        ) : null}
                      </View>
                    );
                  })
                )}
              </View>
            ) : (
              <>
                {details.length ? (
                  <View style={{ gap: 8 }}>
                    {details.map((d) => (
                      <View key={d.icon} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Ionicons name={d.icon} size={16} color={MUTED} />
                        <Text style={{ color: TEXT, fontSize: 14, flex: 1 }}>{d.text}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {shown.teamCode ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: BORDER, backgroundColor: INPUT_BG }}>
                    <Ionicons name="pricetag-outline" size={16} color={MUTED} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: MUTED, fontSize: 11, fontWeight: "700" }}>TEAM CODE</Text>
                      <Text style={{ color: TEXT, fontSize: 16, fontWeight: "800", letterSpacing: 1 }}>{shown.teamCode}</Text>
                    </View>
                    <TouchableOpacity onPress={() => copyTeamCode(shown)} hitSlop={8} accessibilityLabel="Copy team code">
                      <Ionicons name="copy-outline" size={18} color={TEXT} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => shareTeamCode(shown)} hitSlop={8} accessibilityLabel="Share team code">
                      <Ionicons name="share-social-outline" size={18} color={TEXT} />
                    </TouchableOpacity>
                  </View>
                ) : null}

                <View>{renderChallenge()}</View>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
