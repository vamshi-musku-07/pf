import { Ionicons } from "@expo/vector-icons";
import * as Contacts from "expo-contacts";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import { useAppearance } from "@/context/AppearanceContext";
import { readCourtBookingInvites, writeCourtBookingInvites } from "@/lib/courtBookingInvites";

const HEADER_BG = "#1E333E";
const ACCENT_GREEN = "#00B665";
const LIME = "#9AEA62";
const AVATAR_COLORS = ["#F59E0B", "#3B82F6", "#EC4899", "#8B5CF6", "#14B8A6", "#EF4444", "#10B981"];

function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function colorFor(name) {
  let hash = 0;
  for (const ch of String(name || "")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export default function CourtBookingAddPlayersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);

  const bookingId = String(params.bookingId || "");
  const sportTitle = String(params.sport || "Court Booking");
  const timeRange = String(params.timeRange || "");
  const dateDisplay = String(params.dateDisplay || "");
  const venueName = String(params.venueName || "Venue");
  const courtName = String(params.courtName || "Court");
  const ticketCode = String(params.ticketCode || "");

  // "checking" | "undetermined" | "granted" | "denied"
  const [permission, setPermission] = useState("checking");
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [invited, setInvited] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);

  const pageBg = isDark ? T.bg : "#F3F4F6";
  const cardBg = isDark ? "#1C1C1E" : "#FFFFFF";
  const cardBorder = isDark ? "#2C2C2E" : "#E5E7EB";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";

  useEffect(() => {
    readCourtBookingInvites(bookingId).then(setInvited);
  }, [bookingId]);

  const invitedIds = useMemo(() => new Set(invited.map((p) => p.id)), [invited]);

  const fetchContacts = useCallback(async () => {
    setLoadingContacts(true);
    try {
      const { data } = await Contacts.getContactsAsync({
        fields: [
          Contacts.Fields.Name,
          Contacts.Fields.FirstName,
          Contacts.Fields.LastName,
          Contacts.Fields.Emails,
          Contacts.Fields.PhoneNumbers,
          Contacts.Fields.Image,
        ],
        sort: Contacts.SortTypes.FirstName,
      });
      const mapped = (data || [])
        .map((c) => {
          const name = (c.name || [c.firstName, c.lastName].filter(Boolean).join(" ") || "").trim();
          const email = c.emails?.[0]?.email?.trim() || "";
          const phone = c.phoneNumbers?.[0]?.number?.trim() || "";
          if (!name && !email && !phone) return null;
          return {
            id: String(c.id || `${name}-${email}-${phone}`),
            name: name || email || phone,
            email,
            phone,
            imageUri: c.image?.uri || null,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
      setContacts(mapped);
    } catch {
      Alert.alert("Contacts", "Could not load your contacts. Please try again.");
    } finally {
      setLoadingContacts(false);
    }
  }, []);

  const syncContacts = useCallback(async () => {
    if (Platform.OS === "web") {
      Alert.alert("Contacts", "Contacts are only available in the mobile app.");
      return;
    }
    try {
      let perm = await Contacts.getPermissionsAsync();
      if (perm.status !== "granted") perm = await Contacts.requestPermissionsAsync();
      if (perm.status !== "granted") {
        setPermission("denied");
        return;
      }
      setPermission("granted");
      await fetchContacts();
    } catch {
      setPermission("undetermined");
    }
  }, [fetchContacts]);

  // Load straight away if the user already allowed contacts.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (Platform.OS === "web") {
        setPermission("denied");
        return;
      }
      try {
        const perm = await Contacts.getPermissionsAsync();
        if (!alive) return;
        if (perm.status === "granted") {
          setPermission("granted");
          fetchContacts();
        } else {
          setPermission("undetermined");
        }
      } catch {
        if (alive) setPermission("undetermined");
      }
    })();
    return () => {
      alive = false;
    };
  }, [fetchContacts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    const digits = q.replace(/\D/g, "");
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (digits.length > 0 && c.phone.replace(/\D/g, "").includes(digits)),
    );
  }, [contacts, query]);

  const toggleSelected = useCallback((id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toInvite = useMemo(
    () => contacts.filter((c) => selected.has(c.id) && !invitedIds.has(c.id)),
    [contacts, selected, invitedIds],
  );

  const handleInviteContacts = useCallback(async () => {
    if (!toInvite.length) return;
    const lines = [
      `Join my ${sportTitle} game at ${venueName}!`,
      [timeRange, dateDisplay].filter(Boolean).join(" • "),
      ticketCode ? `Booking ID: ${ticketCode} • ${courtName}` : courtName,
    ].filter(Boolean);
    try {
      const res = await Share.share({ message: lines.join("\n") });
      // On iOS, dismissing the share sheet reports dismissedAction; nothing was sent then.
      if (res?.action === Share.dismissedAction) return;
    } catch {
      return;
    }
    const next = [
      ...invited,
      ...toInvite.map(({ id, name, phone, email, imageUri }) => ({ id, name, phone, email, imageUri })),
    ];
    setInvited(next);
    setSelected(new Set());
    writeCourtBookingInvites(bookingId, next);
  }, [toInvite, invited, bookingId, sportTitle, venueName, timeRange, dateDisplay, ticketCode, courtName]);

  const handleClearInvited = useCallback(() => {
    setMenuOpen(false);
    Alert.alert("Clear invited list", "Remove everyone from the invited list for this game?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          setInvited([]);
          writeCourtBookingInvites(bookingId, []);
        },
      },
    ]);
  }, [bookingId]);

  const renderSyncCard = () => {
    const denied = permission === "denied";
    return (
      <View style={[styles.syncCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
        <View style={[styles.syncIcon, { backgroundColor: isDark ? "#14261C" : "#E9F9F0" }]}>
          <Ionicons name="people-outline" size={26} color={ACCENT_GREEN} />
        </View>
        <Text style={[styles.syncTitle, { color: textPrimary }]}>Sync Contacts</Text>
        <Text style={[styles.syncSub, { color: textMuted }]}>
          {denied
            ? "Contacts access is off. Turn it on in Settings to find players in your phone's contact list."
            : "Allow PlayFlash to find players in your phone's contact list"}
        </Text>
        <TouchableOpacity
          onPress={denied ? () => Linking.openSettings() : syncContacts}
          activeOpacity={0.85}
          style={styles.syncBtn}
        >
          <Text style={styles.syncBtnText}>{denied ? "OPEN SETTINGS" : "SYNC NOW"}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderContact = ({ item }) => {
    const isInvited = invitedIds.has(item.id);
    const isSelected = selected.has(item.id);
    const sub = item.phone || item.email;
    return (
      <Pressable
        disabled={isInvited}
        onPress={() => toggleSelected(item.id)}
        style={[styles.row, { borderBottomColor: cardBorder }]}
      >
        {item.imageUri ? (
          <ExpoImage source={{ uri: item.imageUri }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, { backgroundColor: colorFor(item.name) }]}>
            <Text style={styles.avatarInitials}>{initialsOf(item.name)}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.rowName, { color: textPrimary }]} numberOfLines={1}>
            {item.name}
          </Text>
          {sub ? (
            <Text style={[styles.rowSub, { color: textMuted }]} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {isInvited ? (
          <View style={[styles.invitedPill, { borderColor: cardBorder }]}>
            <Text style={[styles.invitedPillText, { color: textMuted }]}>INVITED</Text>
          </View>
        ) : (
          <View
            style={[
              styles.check,
              isSelected
                ? { backgroundColor: ACCENT_GREEN, borderColor: ACCENT_GREEN }
                : { borderColor: isDark ? "#3F3F46" : "#CBD5E1" },
            ]}
          >
            {isSelected ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
          </View>
        )}
      </Pressable>
    );
  };

  const hasContactsAccess = permission === "granted";
  const inviteCount = toInvite.length;

  return (
    <View style={[styles.root, { backgroundColor: pageBg }]}>
      <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.iconBtn} activeOpacity={0.75}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.topRight}>
            <Text style={styles.invitedCount}>INVITED ({invited.length})</Text>
            <TouchableOpacity onPress={() => setMenuOpen(true)} hitSlop={10} style={styles.iconBtn} activeOpacity={0.75}>
              <Ionicons name="ellipsis-vertical" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.title}>Add Players</Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {[sportTitle, timeRange, dateDisplay].filter(Boolean).join(" / ")}
        </Text>
      </View>

      <View style={[styles.searchWrap, { backgroundColor: cardBg, borderColor: cardBorder }]}>
        <Ionicons name="search" size={18} color={textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name, number or email"
          placeholderTextColor={textMuted}
          style={[styles.searchInput, { color: textPrimary }]}
          autoCapitalize="none"
          autoCorrect={false}
          editable={hasContactsAccess}
        />
      </View>

      {/* Single tab: contacts */}
      <View style={[styles.tabRow, { borderBottomColor: cardBorder }]}>
        <View style={styles.tab}>
          <Text style={[styles.tabText, { color: ACCENT_GREEN }]}>Contacts</Text>
          <View style={styles.tabIndicator} />
        </View>
      </View>

      <View style={styles.body}>
        {permission === "checking" || (hasContactsAccess && loadingContacts && !contacts.length) ? (
          <View style={styles.center}>
            <ActivityIndicator color={ACCENT_GREEN} />
          </View>
        ) : !hasContactsAccess ? (
          <View style={{ padding: 16 }}>{renderSyncCard()}</View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            renderItem={renderContact}
            contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={[styles.empty, { color: textMuted }]}>
                {query ? "No contacts match your search." : "No contacts found on this phone."}
              </Text>
            }
          />
        )}
      </View>

      <View
        style={[
          styles.bottomBar,
          { backgroundColor: pageBg, paddingBottom: Math.max(insets.bottom, 12), borderTopColor: cardBorder },
        ]}
      >
        <TouchableOpacity
          onPress={handleInviteContacts}
          disabled={inviteCount === 0}
          activeOpacity={0.85}
          style={[
            styles.inviteBtn,
            inviteCount > 0
              ? { backgroundColor: ACCENT_GREEN, borderColor: ACCENT_GREEN }
              : { backgroundColor: cardBg, borderColor: cardBorder },
          ]}
        >
          <Text style={[styles.inviteBtnText, { color: inviteCount > 0 ? "#FFFFFF" : textMuted }]}>
            {inviteCount > 0 ? `INVITE CONTACTS (${inviteCount})` : "INVITE CONTACTS"}
          </Text>
        </TouchableOpacity>
      </View>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)} />
        <View style={[styles.menu, { backgroundColor: cardBg, borderColor: cardBorder, top: insets.top + 52 }]}>
          {hasContactsAccess ? (
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                fetchContacts();
              }}
            >
              <Ionicons name="refresh" size={18} color={textPrimary} />
              <Text style={[styles.menuText, { color: textPrimary }]}>Refresh contacts</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.menuItem}
            onPress={handleClearInvited}
            disabled={invited.length === 0}
          >
            <Ionicons name="trash-outline" size={18} color={invited.length ? "#E05344" : textMuted} />
            <Text style={[styles.menuText, { color: invited.length ? "#E05344" : textMuted }]}>
              Clear invited list
            </Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    backgroundColor: HEADER_BG,
    paddingHorizontal: 16,
    paddingBottom: 22,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  invitedCount: { color: LIME, fontSize: 13, fontFamily: fonts.bold, letterSpacing: 0.3 },
  title: { color: "#FFFFFF", fontSize: 28, fontFamily: fonts.oswaldBold, marginTop: 16 },
  subtitle: { color: "rgba(255,255,255,0.65)", fontSize: 12, fontFamily: fonts.medium, marginTop: 2 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 16,
    marginTop: 16,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.medium, paddingVertical: 0 },
  tabRow: { flexDirection: "row", paddingHorizontal: 16, marginTop: 14, borderBottomWidth: 1 },
  tab: { paddingVertical: 10, marginRight: 22 },
  tabText: { fontSize: 15, fontFamily: fonts.bold },
  tabIndicator: { height: 3, borderRadius: 2, backgroundColor: ACCENT_GREEN, marginTop: 8 },
  body: { flex: 1 },
  center: { paddingVertical: 60, alignItems: "center" },
  syncCard: { borderRadius: 14, borderWidth: 1, padding: 22, alignItems: "center" },
  syncIcon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  syncTitle: { fontSize: 19, fontFamily: fonts.oswaldBold, letterSpacing: 0.2, marginTop: 12 },
  syncSub: { fontSize: 13, fontFamily: fonts.regular, textAlign: "center", lineHeight: 19, marginTop: 6 },
  syncBtn: {
    alignSelf: "stretch",
    marginTop: 18,
    backgroundColor: ACCENT_GREEN,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  syncBtnText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.extraBold, letterSpacing: 0.5 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarInitials: { color: "#FFFFFF", fontSize: 15, fontFamily: fonts.bold },
  rowName: { fontSize: 15, fontFamily: fonts.semiBold },
  rowSub: { fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  invitedPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  invitedPillText: { fontSize: 10, fontFamily: fonts.bold, letterSpacing: 0.4 },
  empty: { textAlign: "center", marginTop: 40, fontSize: 14, fontFamily: fonts.medium },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  inviteBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
  },
  inviteBtnText: { fontSize: 14, fontFamily: fonts.extraBold, letterSpacing: 0.5 },
  menuBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.25)" },
  menu: {
    position: "absolute",
    right: 16,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 6,
    minWidth: 210,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  menuText: { fontSize: 14, fontFamily: fonts.semiBold },
});
