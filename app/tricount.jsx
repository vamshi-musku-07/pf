import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import QRCode from "react-native-qrcode-svg";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Contacts from "expo-contacts";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Dimensions,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { showLocalNotification } from "@/services/PushNotificationService";
import * as SystemUI from "expo-system-ui";
import * as ImagePicker from "expo-image-picker";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import * as FileSystem from "expo-file-system/legacy";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import LottieView from "lottie-react-native";
import ReceiptScannerModal from "@/components/tricount/ReceiptScannerModal";
import {
  getMyGroupsAPI,
  createGroupAPI,
  getGroupByIdAPI,
  updateGroupAPI,
  addReceiptImageAPI,
  deleteReceiptImageAPI,
  addExpenseAPI,
  editExpenseAPI,
  deleteExpenseAPI,
  addSettlementAPI,
  addMemberAPI,
  removeMemberAPI,
  toggleFavoriteAPI,
  toggleArchiveAPI,
  deleteGroupAPI,
  joinGroupByShareAPI,
  scanReceiptAPI,
} from "@/services/TriCountApi";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { getUsersByIdsAPI } from "@/services/AuthApi";
import {
  createGroupShareLink,
  openWhatsAppPaymentReminder,
  shareTricountGroupInvite,
} from "@/lib/shareLinks";
import { goBackTo, getBackToParam, BACK_TO_HOME } from "@/lib/navigationBack";
import { useAIRefresh } from "@/lib/aiEvents";
import { useSectionBackStack } from "@/lib/useSectionBackStack";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { fonts } from "@/constants/typography";

/** Oswald for Split Bill home heading + side heading. */
const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
  sideBold: fonts.bold,
};

const EMPTY_GROUPS_IMG = require("@/assets/images/tricount/split-bill-empty-groups.png");
const EMPTY_GROUP_EXPENSE_IMG = require("@/assets/images/tricount/group-empty-expense-v3.jpg");
const EMPTY_HISTORY_IMG = require("@/assets/images/tricount/history-empty-transparent.png");
const SUCCESS_SOUND = require("@/assets/sounds/success.mp3");
const ACCENT_BLUE = "#00BAF2";
const HOT_TOAST_BG = "#FF4D4F";

let successAudioReady = false;
function playSuccessSound() {
  try {
    if (!successAudioReady) {
      successAudioReady = true;
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: "mixWithOthers",
      }).catch(() => {});
    }
    const player = createAudioPlayer(SUCCESS_SOUND);
    player.play();
    const release = () => {
      try {
        player.remove();
      } catch {
        /* ignore */
      }
    };
    player.addListener?.("playbackStatusUpdate", (status) => {
      if (status?.didJustFinish) release();
    });
    setTimeout(release, 8000);
  } catch {
    /* ignore audio failures */
  }
}

/** Pairwise debts from expenses + settlements (simplify OFF). */
function computeDetailedDebtsFromGroup(groupLike = {}) {
  const members = groupLike.members || [];
  const nameOf = (userId) => {
    const m = members.find((x) => String(x.userId || x._id || "") === String(userId));
    return m?.name || "Member";
  };
  const pair = {};
  const addDebt = (fromUserId, toUserId, amount, fromName, toName) => {
    const from = String(fromUserId || "");
    const to = String(toUserId || "");
    let amt = Math.round((Number(amount) || 0) * 100) / 100;
    if (!from || !to || from === to || amt < 0.01) return;
    const revKey = `${to}|${from}`;
    if (pair[revKey]) {
      if (pair[revKey].amount + 0.001 >= amt) {
        pair[revKey].amount = Math.round((pair[revKey].amount - amt) * 100) / 100;
        if (pair[revKey].amount < 0.01) delete pair[revKey];
        return;
      }
      amt = Math.round((amt - pair[revKey].amount) * 100) / 100;
      delete pair[revKey];
      if (amt < 0.01) return;
    }
    const key = `${from}|${to}`;
    if (!pair[key]) {
      pair[key] = {
        fromUserId: from,
        fromName: fromName || nameOf(from),
        toUserId: to,
        toName: toName || nameOf(to),
        amount: 0,
      };
    }
    pair[key].amount = Math.round((pair[key].amount + amt) * 100) / 100;
  };

  (groupLike.expenses || []).forEach((expense) => {
    const payerId = String(expense.paidBy?.userId || expense.paidBy || "");
    const payerName = expense.paidBy?.name || nameOf(payerId);
    const splits = expense.splits || [];
    const fallbackShare =
      splits.length > 0 ? (Number(expense.amount) || 0) / splits.length : 0;
    splits.forEach((split) => {
      const splitUserId = String(split.userId || "");
      if (!splitUserId || splitUserId === payerId) return;
      const raw = Number(split.amount);
      const share = Number.isFinite(raw) && raw > 0 ? raw : fallbackShare;
      addDebt(splitUserId, payerId, share, split.name || nameOf(splitUserId), payerName);
    });
  });
  (groupLike.settlements || []).forEach((s) => {
    addDebt(s.toUserId, s.fromUserId, s.amount, s.toName || nameOf(s.toUserId), s.fromName || nameOf(s.fromUserId));
  });
  return Object.values(pair).filter((d) => d.amount > 0.01);
}

/** Minimized repayments from net balances (simplify ON). */
function computeSimplifiedDebtsFromBalances(balanceRows = []) {
  const balances = (balanceRows || []).map((b) => ({
    userId: String(b.userId || ""),
    name: b.name || "Member",
    balance: Number(b.balance) || 0,
  }));
  const debtors = balances.filter((b) => b.balance < -0.01).sort((a, b) => a.balance - b.balance);
  const creditors = balances.filter((b) => b.balance > 0.01).sort((a, b) => b.balance - a.balance);
  const debts = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const owed = Math.abs(debtors[i].balance);
    const credit = creditors[j].balance;
    const amount = Math.round(Math.min(owed, credit) * 100) / 100;
    if (amount > 0.01) {
      debts.push({
        fromUserId: debtors[i].userId,
        fromName: debtors[i].name,
        toUserId: creditors[j].userId,
        toName: creditors[j].name,
        amount,
      });
    }
    debtors[i].balance = Math.round((debtors[i].balance + amount) * 100) / 100;
    creditors[j].balance = Math.round((creditors[j].balance - amount) * 100) / 100;
    if (Math.abs(debtors[i].balance) < 0.01) i += 1;
    if (Math.abs(creditors[j].balance) < 0.01) j += 1;
  }
  return debts;
}

function HotTopToast({ visible, message, tone = "hot", topInset = 12, onHide }) {
  const anim = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const hideRef = useRef(onHide);
  hideRef.current = onHide;

  useEffect(() => {
    if (!visible || !message) return undefined;
    anim.setValue(-120);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(anim, { toValue: 0, friction: 8, tension: 80, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
    const t = setTimeout(() => {
      Animated.parallel([
        Animated.timing(anim, { toValue: -120, duration: 220, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) hideRef.current?.();
      });
    }, 2600);
    return () => clearTimeout(t);
  }, [visible, message, anim, opacity]);

  if (!visible || !message) return null;

  const isInfo = tone === "info";
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: Math.max(topInset, 12) + 8,
        left: 16,
        right: 16,
        zIndex: 9999,
        elevation: 30,
        opacity,
        transform: [{ translateY: anim }],
      }}
    >
      <View
        style={{
          backgroundColor: isInfo ? ACCENT_BLUE : HOT_TOAST_BG,
          borderRadius: 14,
          paddingHorizontal: 16,
          paddingVertical: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          shadowColor: "#000",
          shadowOpacity: 0.35,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
        }}
      >
        <Ionicons name={isInfo ? "information-circle" : "warning"} size={18} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", flex: 1, lineHeight: 19 }}>
          {message}
        </Text>
      </View>
    </Animated.View>
  );
}

/** Cascading chevrons pointing at the CTA. */
function AnimatedDownChevrons() {
  const a0 = useRef(new Animated.Value(0)).current;
  const a1 = useRef(new Animated.Value(0)).current;
  const a2 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulse = (v, delay) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(v, { toValue: 1, duration: 420, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.25, duration: 420, useNativeDriver: true }),
        ])
      );
    const loops = [pulse(a0, 0), pulse(a1, 140), pulse(a2, 280)];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [a0, a1, a2]);

  const chevronStyle = (v) => ({
    marginTop: -8,
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }),
    transform: [
      {
        translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }),
      },
    ],
  });

  return (
    <View style={{ alignItems: "center", marginTop: 18, height: 42, justifyContent: "flex-start" }}>
      <Animated.View style={[{ marginTop: 0 }, chevronStyle(a0)]}>
        <Ionicons name="chevron-down" size={18} color={ACCENT_BLUE} />
      </Animated.View>
      <Animated.View style={chevronStyle(a1)}>
        <Ionicons name="chevron-down" size={18} color={ACCENT_BLUE} />
      </Animated.View>
      <Animated.View style={chevronStyle(a2)}>
        <Ionicons name="chevron-down" size={18} color={ACCENT_BLUE} />
      </Animated.View>
    </View>
  );
}

/** Blue CTA with looping shine sweep. */
function ShinyAddExpenseButton({ onPress, label = "Add Expense" }) {
  const shine = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shine, { toValue: 1, duration: 1600, useNativeDriver: true }),
        Animated.delay(900),
        Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [shine]);

  const shineX = shine.interpolate({
    inputRange: [0, 1],
    outputRange: [-120, 320],
  });

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={{
        backgroundColor: ACCENT_BLUE,
        borderRadius: 28,
        paddingVertical: 15,
        alignItems: "center",
        flexDirection: "row",
        justifyContent: "center",
        gap: 8,
        overflow: "hidden",
        shadowColor: ACCENT_BLUE,
        shadowOpacity: 0.55,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 0 },
        elevation: 8,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          width: 70,
          transform: [{ translateX: shineX }, { skewX: "-20deg" }],
          opacity: 0.45,
        }}
      >
        <LinearGradient
          colors={["transparent", "rgba(255,255,255,0.85)", "transparent"]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
      <Ionicons name="add" size={22} color="#fff" />
      <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>{label}</Text>
    </TouchableOpacity>
  );
}

const SUCCESS_GREEN = "#1FAF4B";

/** Full-screen success burst — expense added / settled. */
function SplitSuccessOverlay({ visible, mode = "expense", title, subtitle, footer, onDone }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0.2)).current;
  const ring1 = useRef(new Animated.Value(0.4)).current;
  const ring2 = useRef(new Animated.Value(0.4)).current;
  const contentY = useRef(new Animated.Value(28)).current;
  const contentOp = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0.35)).current;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!visible) return undefined;
    opacity.setValue(0);
    checkScale.setValue(0.2);
    ring1.setValue(0.45);
    ring2.setValue(0.35);
    contentY.setValue(28);
    contentOp.setValue(0);
    glow.setValue(0.35);

    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 0.85, duration: 700, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ])
    );

    const enter = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.stagger(70, [
        Animated.spring(ring2, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }),
        Animated.spring(ring1, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
        Animated.spring(checkScale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.delay(160),
        Animated.parallel([
          Animated.timing(contentOp, { toValue: 1, duration: 320, useNativeDriver: true }),
          Animated.spring(contentY, { toValue: 0, friction: 8, tension: 70, useNativeDriver: true }),
        ]),
      ]),
    ]);

    glowLoop.start();
    enter.start();

    const t = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 280, useNativeDriver: true }).start(({ finished }) => {
        if (finished) doneRef.current?.();
      });
    }, 2200);

    return () => {
      clearTimeout(t);
      glowLoop.stop();
    };
  }, [visible, opacity, checkScale, ring1, ring2, contentY, contentOp, glow]);

  if (!visible) return null;

  const isSettle = mode === "settled";

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => doneRef.current?.()}>
      <Animated.View
        style={{
          flex: 1,
          backgroundColor: SUCCESS_GREEN,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 28,
          opacity,
        }}
      >
        <StatusBar barStyle="light-content" backgroundColor={SUCCESS_GREEN} translucent />
        <View style={{ alignItems: "center", marginBottom: 28 }}>
          <Animated.View
            style={{
              position: "absolute",
              width: 168,
              height: 168,
              borderRadius: 84,
              backgroundColor: "rgba(255,255,255,0.14)",
              opacity: glow,
              transform: [{ scale: ring2 }],
            }}
          />
          <Animated.View
            style={{
              position: "absolute",
              width: 124,
              height: 124,
              borderRadius: 62,
              backgroundColor: "rgba(255,255,255,0.2)",
              transform: [{ scale: ring1 }],
            }}
          />
          <Animated.View
            style={{
              width: 78,
              height: 78,
              borderRadius: 39,
              backgroundColor: "rgba(255,255,255,0.28)",
              alignItems: "center",
              justifyContent: "center",
              transform: [{ scale: checkScale }],
            }}
          >
            <Ionicons name="checkmark" size={44} color="#fff" />
          </Animated.View>
        </View>

        <Animated.View
          style={{
            alignItems: "center",
            opacity: contentOp,
            transform: [{ translateY: contentY }],
          }}
        >
          {isSettle ? (
            <>
              <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 40, textAlign: "center" }}>
                {title}
              </Text>
              <Text style={{ color: "rgba(255,255,255,0.95)", fontSize: 17, marginTop: 10, textAlign: "center" }}>
                {subtitle}
              </Text>
            </>
          ) : (
            <>
              <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, textAlign: "center" }}>
                {title || "Expense Added !"}
              </Text>
              {!!subtitle && (
                <Text style={{ color: "rgba(255,255,255,0.95)", fontSize: 16, marginTop: 10, textAlign: "center" }}>
                  {subtitle}
                </Text>
              )}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 18 }}>
                <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>
                  {footer || "All members notified"}
                </Text>
                <Ionicons name="notifications-outline" size={16} color="#fff" />
              </View>
            </>
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/** Events violet — bottom-nav New (+) button. */
const ACCENT_VIOLET = "#7C5CFF";
const NAV_BAR_BG = "#0D0D0D";
const NAV_PILL = "#2A2A2A";
/** ~90% black / 10% gray charcoal (less harsh than pure #000). */
const CONTACTS_BG = "#121214";
const CONTACT_AVATAR_COLORS = ["#5B8DEF", "#7C5CFF", "#0EA5E9", "#14B8A6", "#F59E0B", "#EC4899", "#8B5CF6", "#22C55E"];

const contactInitials = (name = "") => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  return (parts[0] || "?").slice(0, 2).toUpperCase();
};

const contactAvatarColor = (seed = "") => {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return CONTACT_AVATAR_COLORS[hash % CONTACT_AVATAR_COLORS.length];
};

const normalizePhoneDigits = (phone = "") => String(phone || "").replace(/\D/g, "");

const phonesMatch = (a = "", b = "") => {
  const left = normalizePhoneDigits(a);
  const right = normalizePhoneDigits(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const shortLeft = left.slice(-10);
  const shortRight = right.slice(-10);
  return shortLeft.length >= 7 && shortLeft === shortRight;
};

const findDeviceContact = (person, contacts = []) => {
  if (!person || !contacts?.length) return null;
  const contactId = person.contactId || person.contact_id || "";
  const email = String(person.email || "").trim().toLowerCase();
  const phone = person.phone || person.phoneNumber || "";
  const name = String(person.name || "").trim().toLowerCase();

  if (contactId) {
    const byId = contacts.find((c) => c.id === contactId);
    if (byId) return byId;
  }
  if (email) {
    const byEmail = contacts.find((c) => c.email && c.email.toLowerCase() === email);
    if (byEmail) return byEmail;
  }
  if (phone) {
    const byPhone = contacts.find((c) => phonesMatch(c.phone, phone));
    if (byPhone) return byPhone;
  }
  if (name) {
    const byName = contacts.find((c) => String(c.name || "").trim().toLowerCase() === name);
    if (byName) return byName;
  }
  return null;
};

const resolvePersonPhotoUri = ({ person, contacts = [], selfId = "", backendUser = null } = {}) => {
  if (!person) return null;
  const id = String(person.userId || person._id || person.id || "");
  if (selfId && id && id === String(selfId) && backendUser?.profilePicture) {
    return backendUser.profilePicture;
  }
  if (person.profilePicture) return person.profilePicture;
  if (person.imageUri) return person.imageUri;
  if (person.raw?.profilePicture) return person.raw.profilePicture;
  if (person.raw?.imageUri) return person.raw.imageUri;
  return findDeviceContact(person, contacts)?.imageUri || null;
};

function PersonAvatar({
  name = "",
  uri,
  size = 44,
  style,
  textStyle,
  borderWidth = 0,
  borderColor = "transparent",
}) {
  const label = String(name || "").replace(/\s*\(You\)\s*$/i, "").trim() || "?";
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: contactAvatarColor(label),
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderWidth,
          borderColor,
        },
        style,
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} />
      ) : (
        <Text style={[{ color: "#fff", fontWeight: "700", fontSize: Math.max(11, Math.round(size * 0.34)) }, textStyle]}>
          {contactInitials(label)}
        </Text>
      )}
    </View>
  );
}

/** Quick-add expense category chips (Paytm-style). */
const QUICK_EXPENSE_CATEGORIES = [
  { key: "food", label: "Food", emoji: "🍔", api: "food" },
  { key: "groceries", label: "Groceries", emoji: "🥬", api: "food" },
  { key: "travel", label: "Travel", emoji: "🧳", api: "travel" },
  { key: "bills", label: "Bills", emoji: "🧾", api: "general" },
  { key: "shopping", label: "Shopping", emoji: "🛒", api: "shopping" },
  { key: "fuel", label: "Fuel", emoji: "⛽", api: "travel" },
  { key: "entertainment", label: "Entertainment", emoji: "🍿", api: "entertainment" },
];

const HOW_TO_SPLIT_TABS = [
  { key: "equal", label: "Equally", icon: "reorder-four-outline", glyph: "=" },
  { key: "exact", label: "By Amounts", icon: "cash-outline", glyph: null },
  { key: "shares", label: "By Shares", icon: "pie-chart-outline", glyph: null },
  { key: "percentage", label: "By Percentage", icon: null, glyph: "%" },
];

const SPLIT_METHOD_LABELS = {
  equal: "Equally",
  exact: "By Amounts",
  shares: "By Shares",
  percentage: "By Percentage",
};

const emptySplitDraft = (memberIds = []) => ({
  method: "equal",
  selectedIds: [...memberIds],
  exact: Object.fromEntries(memberIds.map((id) => [id, ""])),
  shares: Object.fromEntries(memberIds.map((id) => [id, "0"])),
  percentage: Object.fromEntries(memberIds.map((id) => [id, ""])),
});

const CATEGORIES = [
  { value: "travel", label: "Travel", icon: "airplane-outline" },
  { value: "housing", label: "Housing", icon: "home-outline" },
  { value: "food", label: "Food", icon: "restaurant-outline" },
  { value: "entertainment", label: "Entertainment", icon: "film-outline" },
  { value: "shopping", label: "Shopping", icon: "bag-outline" },
  { value: "couple", label: "Couple", icon: "heart-outline" },
  { value: "project", label: "Project", icon: "clipboard-outline" },
  { value: "general", label: "General", icon: "cube-outline" },
];

const LEGACY_EXPENSE_CATEGORY_MAP = {
  transport: "travel",
  accommodation: "housing",
  utilities: "general",
};

/** Map UI / legacy values to API expense category (matches tricount-service validation). */
const normalizeExpenseCategory = (category) => {
  const raw = String(category || "").toLowerCase().trim();
  if (!raw) return "general";
  if (LEGACY_EXPENSE_CATEGORY_MAP[raw]) return LEGACY_EXPENSE_CATEGORY_MAP[raw];
  if (CATEGORIES.some((c) => c.value === raw) || raw === "other") return raw;
  return "general";
};

const defaultExpenseCategoryForGroup = (groupCategory) =>
  normalizeExpenseCategory(groupCategory || "general");

/** Map OCR/API category → quick-add chip. */
const quickChipFromApiCategory = (category) => {
  const api = normalizeExpenseCategory(category);
  const chip =
    QUICK_EXPENSE_CATEGORIES.find((c) => c.api === api && c.key === api) ||
    QUICK_EXPENSE_CATEGORIES.find((c) => c.api === api) ||
    QUICK_EXPENSE_CATEGORIES.find((c) => c.key === "bills");
  return chip
    ? { categoryKey: chip.key, categoryEmoji: chip.emoji, apiCategory: api }
    : { categoryKey: "", categoryEmoji: "", apiCategory: api };
};

const parseReceiptDate = (raw) => {
  if (!raw) return null;
  const iso = String(raw).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "INR"];
const EXPENSE_CURRENCY_OPTIONS = [
  { code: "INR", symbol: "₹", label: "Rupees" },
  { code: "USD", symbol: "$", label: "Dollar" },
];
const INPUT_PLACEHOLDER_COLOR = "#6B7280";
const CREATE_GROUP_INPUT_STYLE = {
  backgroundColor: "#F3F4F6",
  borderRadius: 12,
  padding: 14,
  fontSize: 15,
  color: "#111827",
  borderWidth: 1,
  borderColor: "#E5E7EB",
};

/** Enough height for all split rows; cap so modal still scrolls on small screens. */
const splitListMaxHeight = (memberCount) =>
  Math.min(Math.max((memberCount || 1) * 48 + 16, 96), 320);

const EXPENSE_FILTER_CATEGORIES = [
  { value: "all", label: "All" },
  ...CATEGORIES,
  { value: "other", label: "Other" },
];

const CATEGORY_COLORS = {
  travel: "#889ec2",
  housing: "#aa9acf",
  food: "#F59E0B",
  entertainment: "#f19d9d",
  shopping: "#EC4899",
  couple: "#F43F5E",
  other: "#6B7280",
  general: "#8a96ad",
  project: "#10B981",
};

const formatCurrency = (amount, currency = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount || 0);
  } catch {
    return `${currency} ${(amount || 0).toFixed(2)}`;
  }
};

const currencySymbol = (currency = "USD") => {
  try {
    const parts = new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value || currency;
  } catch {
    const map = { USD: "$", EUR: "€", GBP: "£", INR: "₹", JPY: "¥" };
    return map[currency] || currency;
  }
};

const matchesExpenseSearch = (expense, query) => {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const description = (expense.description || "").toLowerCase();
  const amount = String(expense.amount ?? "");
  const notes = (expense.notes || "").toLowerCase();
  return tokens.every((token) => description.includes(token) || amount.includes(token) || notes.includes(token));
};

/** Match saved category or keywords in description/notes (e.g. "travelling" → Travel tab). */
const CATEGORY_FILTER_KEYWORDS = {
  travel: ["travel", "travelling", "traveling", "trip", "flight", "hotel", "taxi", "uber", "cab"],
  housing: ["housing", "rent", "mortgage", "airbnb", "apartment", "lease"],
  food: ["food", "restaurant", "meal", "lunch", "dinner", "breakfast", "grocery", "cafe", "coffee"],
  entertainment: ["entertainment", "movie", "cinema", "concert", "game", "party", "netflix"],
  shopping: ["shopping", "shop", "store", "amazon", "mall", "clothes"],
  couple: ["couple", "date", "gift", "anniversary"],
  project: ["project", "office", "work", "client"],
  general: ["general", "misc", "other"],
};

const matchesExpenseCategoryFilter = (expense, filter) => {
  if (filter === "all") return true;

  const category = normalizeExpenseCategory(expense.category);
  const text = `${expense.description || expense.title || ""} ${expense.notes || ""}`.toLowerCase();

  if (category === filter) return true;

  const keywords = CATEGORY_FILTER_KEYWORDS[filter];
  if (keywords?.some((word) => text.includes(word))) return true;

  if (filter === "other") {
    const matchedElsewhere = Object.entries(CATEGORY_FILTER_KEYWORDS).some(([key, words]) => {
      if (key === "other" || key === "general") return false;
      return category === key || words.some((word) => text.includes(word));
    });
    return !matchedElsewhere;
  }

  return false;
};

const inferExpenseCategoryFromText = (description = "", notes = "") => {
  const text = `${description} ${notes}`.toLowerCase();
  for (const [key, words] of Object.entries(CATEGORY_FILTER_KEYWORDS)) {
    if (key === "general" || key === "other") continue;
    if (words.some((word) => text.includes(word))) return key;
  }
  return "general";
};

const sumTrackedByCurrency = (groupsList) => {
  const totals = {};
  groupsList.forEach((group) => {
    const currency = group.currency || "USD";
    const groupTotal = group.totalExpenses
      ?? (group.expenses || []).reduce((sum, expense) => sum + (expense.amount || 0), 0);
    totals[currency] = (totals[currency] || 0) + groupTotal;
  });
  return totals;
};

const formatTrackedTotals = (totalsByCurrency) => {
  const entries = Object.entries(totalsByCurrency);
  if (!entries.length) return "—";
  if (entries.length === 1) {
    const [currency, amount] = entries[0];
    return formatCurrency(amount, currency);
  }
  return entries.map(([currency, amount]) => formatCurrency(amount, currency)).join(" · ");
};

/** Never mix currencies into one number — join as "₹66 · $20". */
const formatMultiCurrencyAmounts = (rows, amountKey = "amount", fallbackCurrency = "INR") => {
  const parts = (rows || [])
    .map((row) => ({
      currency: row.currency || fallbackCurrency,
      amount: Math.round((Number(row[amountKey]) || 0) * 100) / 100,
    }))
    .filter((row) => row.amount >= 0.01);
  if (!parts.length) return formatCurrency(0, fallbackCurrency);
  return parts.map((row) => formatCurrency(row.amount, row.currency)).join(" · ");
};

const formatDate = (d) => {
  if (!d) return "";
  const date = new Date(d);
  const now = new Date();

  // Compare calendar day boundaries in local time.
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((startOfNow - startOfDate) / 86400000);

  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff}d ago`;
  if (diff < 30) return `${Math.ceil(diff / 7)}w ago`;
  return date.toLocaleDateString();
};

const humanizeValidationLine = (line) => {
  const text = String(line || "").trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  if (lower.includes("paidbyuserid")) return "Select who paid for this expense.";
  if (lower.includes("description")) return "Add a description for this expense.";
  if (lower.includes("amount")) return "Enter a valid expense amount.";
  if (lower.includes("split")) return text;
  return text.replace(/^"([^"]+)"\s/, (_, field) => `${field}: `);
};

const getErrorMessage = (err, fallback) => {
  const data = err?.response?.data;
  if (typeof data === "string" && data.trim()) return data.trim();
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const joined = data.errors
      .map((e) => humanizeValidationLine(typeof e === "string" ? e : e?.message || e?.msg))
      .filter(Boolean)
      .join("\n");
    if (joined) return joined;
  }
  if (typeof data?.message === "string" && data.message.trim() && data.message !== "Validation error") {
    return data.message.trim();
  }
  if (typeof err?.message === "string" && err.message.trim() && err.message.toLowerCase() !== "error") {
    return err.message.trim();
  }
  return fallback;
};

const getExpenseValidationIssue = (form, currency = "USD") => {
  if (!form.description?.trim()) {
    return {
      title: "Description required",
      message: "Add a short description (e.g. groceries, dinner, taxi).",
    };
  }
  if (!String(form.amount ?? "").trim()) {
    return {
      title: "Amount required",
      message: `Enter how much was spent (${currency}).`,
    };
  }
  const totalAmount = parseFloat(form.amount);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return {
      title: "Invalid amount",
      message: "Enter a valid number greater than zero.",
    };
  }
  if (!form.paidByUserId) {
    return {
      title: "Who paid?",
      message: 'Tap a member under "Paid by" — choose who paid for this expense.',
    };
  }
  return null;
};

const showExpenseValidationAlert = (issue) => {
  if (issue) Alert.alert(issue.title, issue.message);
};

const { height: WINDOW_HEIGHT } = Dimensions.get("window");
const EXPENSE_MODAL_MAX_HEIGHT = Math.round(WINDOW_HEIGHT * 0.9);
const EXPENSE_SHEET_HEADER_HEIGHT = 88;
const EXPENSE_SHEET_FOOTER_HEIGHT = 84;
const CREATE_GROUP_MODAL_MAX_HEIGHT = Math.round(WINDOW_HEIGHT * 0.88);
const CREATE_GROUP_SHEET_HEADER_HEIGHT = 56;
const CREATE_GROUP_SHEET_FOOTER_HEIGHT = 88;

const getCreateGroupSheetLayout = (keyboardInset, bottomInset = 0, topInset = 0) => {
  const footerHeight = CREATE_GROUP_SHEET_FOOTER_HEIGHT + bottomInset;
  const sheetMaxHeight = Math.max(
    280,
    Math.min(CREATE_GROUP_MODAL_MAX_HEIGHT, WINDOW_HEIGHT - topInset - Math.max(keyboardInset, bottomInset) - 16),
  );
  const scrollMaxHeight = Math.max(
    120,
    sheetMaxHeight - CREATE_GROUP_SHEET_HEADER_HEIGHT - footerHeight - 16,
  );
  return { sheetMaxHeight, scrollMaxHeight };
};

const getExpenseSheetLayout = (keyboardInset, bottomInset = 0, topInset = 0) => {
  const footerHeight = EXPENSE_SHEET_FOOTER_HEIGHT + bottomInset;
  const sheetMaxHeight = Math.max(
    320,
    Math.min(EXPENSE_MODAL_MAX_HEIGHT, WINDOW_HEIGHT - topInset - Math.max(keyboardInset, bottomInset) - 16),
  );
  const scrollMaxHeight = Math.max(
    180,
    sheetMaxHeight - EXPENSE_SHEET_HEADER_HEIGHT - footerHeight - 16,
  );
  return { sheetMaxHeight, scrollMaxHeight };
};

const sanitizeSharesInput = (text) => String(text ?? "").replace(/\D/g, "").slice(0, 4);

const getSharesSplitDisplayValue = (sharesMap, userId) => {
  const raw = sharesMap?.[userId];
  if (raw === undefined || raw === null || raw === "") return "";
  return String(raw);
};

const scrollToFieldY = (scrollRef, yOffset, delayMs = Platform.OS === "ios" ? 320 : 150) => {
  setTimeout(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, yOffset - 100),
      animated: true,
    });
  }, delayMs);
};

/**
 * Expense sheet overlay (same window as screen — keyboard resize works on all Android devices).
 * Not RN Modal: Modal uses a separate window where keyboard height is often wrong (Poco/MIUI).
 */
function ExpenseModalFrame({
  visible,
  onRequestClose,
  onDismiss,
  keyboardPad,
  bottomInset = 0,
  sheetMaxHeight,
  scrollMaxHeight,
  keyboardOpen,
  scrollRef,
  header,
  footer,
  children,
}) {
  const footerBottomPad = Math.max(12, bottomInset + 12);
  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onRequestClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onRequestClose]);

  if (!visible) return null;

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1000,
        elevation: 24,
      }}
    >
      <View style={{ flex: 1, justifyContent: "flex-end", paddingBottom: keyboardPad, backgroundColor: "rgba(0,0,0,0.5)" }}>
        <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onDismiss} />
        <View
          style={{
            backgroundColor: "#fff",
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            maxHeight: sheetMaxHeight,
            width: "100%",
            overflow: "hidden",
          }}
        >
          {header}
          <ScrollView
            ref={scrollRef}
            style={{ maxHeight: scrollMaxHeight, flexGrow: 0, flexShrink: 1 }}
            keyboardShouldPersistTaps="always"
            keyboardDismissMode="none"
            showsVerticalScrollIndicator={keyboardOpen}
            nestedScrollEnabled
            contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 12 }}
          >
            {children}
          </ScrollView>
          <View
            style={{
              paddingHorizontal: 24,
              paddingTop: 12,
              paddingBottom: footerBottomPad,
              borderTopWidth: 1,
              borderTopColor: "#F3F4F6",
              backgroundColor: "#fff",
              flexShrink: 0,
            }}
          >
            {footer}
          </View>
        </View>
      </View>
    </View>
  );
}

const TRICOUNT_SHARE_ID_PATTERN = /^[a-f0-9]{12}$/i;

const extractTricountShareIdFromPath = (pathname) => {
  const segments = String(pathname || "")
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);

  const shareIndex = segments.findIndex((segment) => segment.toLowerCase() === "share");
  const shareId = shareIndex >= 0 ? segments[shareIndex + 1] : "";
  if (TRICOUNT_SHARE_ID_PATTERN.test(shareId)) return shareId;

  const joinIndex = segments.findIndex((segment) => segment.toLowerCase() === "join");
  if (joinIndex >= 0 && segments[joinIndex + 1]?.toLowerCase() === "tricount") {
    const joinShareId = segments[joinIndex + 2] || "";
    if (TRICOUNT_SHARE_ID_PATTERN.test(joinShareId)) return joinShareId;
  }

  return "";
};

const extractTricountShareId = (input) => {
  if (typeof input !== "string") return "";

  const trimmed = input.trim();
  if (!trimmed) return "";

  if (TRICOUNT_SHARE_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  const contextualMatch = trimmed.match(
    /(?:shareId=|\/join\/tricount\/|\/share\/|invite\s+code[:\s]+)([a-f0-9]{12})(?![a-f0-9])/i
  );
  if (contextualMatch?.[1] && TRICOUNT_SHARE_ID_PATTERN.test(contextualMatch[1])) {
    return contextualMatch[1];
  }

  try {
    const url = new URL(trimmed);
    const queryShareId = (url.searchParams.get("shareId") || "").trim();
    if (TRICOUNT_SHARE_ID_PATTERN.test(queryShareId)) {
      return queryShareId;
    }

    return extractTricountShareIdFromPath(url.pathname);
  } catch {
    return "";
  }
};

const INVALID_TRICOUNT_SHARE_MESSAGE = "This is not a valid split-bill invite.";

// ============ Skeleton Card ============
function SkeletonCard() {
  const anim = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <Animated.View style={{ opacity: anim, backgroundColor: "#EEC08C", borderRadius: 28, overflow: "hidden", marginBottom: 14 }}>
      <View style={{ padding: 16 }}>
        {/* Receipt + category row */}
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          <View style={{ width: 72, height: 28, backgroundColor: "#1F2937", borderRadius: 8 }} />
          <View style={{ width: 60, height: 28, backgroundColor: "#d4a96a", borderRadius: 8 }} />
        </View>
        {/* Divider */}
        <View style={{ height: 2, backgroundColor: "#c49050", borderRadius: 1, marginBottom: 12 }} />
        {/* Title placeholder */}
        <View style={{ width: "60%", height: 14, backgroundColor: "#c49050", borderRadius: 6, marginBottom: 8 }} />
        <View style={{ width: "40%", height: 32, backgroundColor: "#1F2937", borderRadius: 8, marginBottom: 12 }} />
        {/* Amount placeholder */}
        <View style={{ width: "30%", height: 12, backgroundColor: "#c49050", borderRadius: 6, marginBottom: 6 }} />
        <View style={{ width: "55%", height: 36, backgroundColor: "#1F2937", borderRadius: 8, marginBottom: 12 }} />
        {/* Bottom strip */}
        <View style={{ height: 44, backgroundColor: "#1F2937", borderRadius: 12 }} />
      </View>
    </Animated.View>
  );
}

// ============ Receipt Images Component ============
function ReceiptImages({ exp, groupId, currentUserId, isCreator, onUpdate, idToName = {} }) {
  const [uploading, setUploading] = React.useState(false);
  const [viewImage, setViewImage] = React.useState(null);
  const images = exp.receiptImages || [];

  const handleUpload = async () => {
    if (!(await ensurePhotoLibraryAccess())) return Alert.alert("Permission needed", "Please allow photo access.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", allowsEditing: false, quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    setUploading(true);
    try {
      const asset = result.assets[0];
      const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      const res = await addReceiptImageAPI(groupId, exp._id, base64, asset.mimeType || "image/jpeg");
      onUpdate(res);
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to upload image");
    } finally { setUploading(false); }
  };

  const handleCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") return Alert.alert("Permission needed", "Please allow camera access.");
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: false, quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    setUploading(true);
    try {
      const asset = result.assets[0];
      const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      const res = await addReceiptImageAPI(groupId, exp._id, base64, asset.mimeType || "image/jpeg");
      onUpdate(res);
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to upload image");
    } finally { setUploading(false); }
  };

  const handleDelete = (imageId) => {
    Alert.alert("Delete Image", "Remove this receipt image?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          const res = await deleteReceiptImageAPI(groupId, exp._id, imageId);
          onUpdate(res);
        } catch { Alert.alert("Error", "Failed to delete image"); }
      }},
    ]);
  };

  const pickSource = () => {
    Alert.alert("Add Receipt Image", "Choose source", [
      { text: "Camera", onPress: handleCamera },
      { text: "Gallery", onPress: handleUpload },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  return (
    <View style={{ marginTop: 12 }}>
      {/* Divider */}
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
        <View className="rounded-r-full" style={{ width: 14, height: 18, backgroundColor: "#050a16", marginLeft: -16 }} />
        <View style={{ flex: 1, borderTopWidth: 2, borderColor: "#050a16", borderStyle: "dashed", marginHorizontal: 4 }} />
        <View className="rounded-l-full" style={{ width: 14, height: 18, backgroundColor: "#050a16", marginRight: -16 }} />
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <Text style={{ color: "#475569", fontSize: 10, fontWeight: "700" }}>
          BILL IMAGES {images.length > 0 ? `(${images.length})` : ""}
        </Text>
        <TouchableOpacity onPress={pickSource} disabled={uploading}
          style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#1F2937", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 }}>
          {uploading ? <ActivityIndicator size={12} color="#9AEA62" /> : <Ionicons name="camera-outline" size={13} color="#9AEA62" />}
          <Text style={{ color: "#9AEA62", fontSize: 11, fontWeight: "700" }}>{uploading ? "Uploading…" : "Add"}</Text>
        </TouchableOpacity>
      </View>

      {images.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {images.map((img) => (
            <View key={img._id} style={{ position: "relative" }}>
              <TouchableOpacity
                onPress={() => setViewImage(img)}
                onLongPress={() => {
                  const canDelete = img.uploadedBy === currentUserId || isCreator;
                  if (canDelete) handleDelete(img._id);
                }}
                delayLongPress={400}
              >
                <Image
                  source={{ uri: img.url }}
                  style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: "#1F2937" }}
                  resizeMode="cover"
                />
              </TouchableOpacity>
              <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "rgba(0,0,0,0.55)", borderBottomLeftRadius: 10, borderBottomRightRadius: 10, paddingVertical: 2, alignItems: "center" }}>
                <Text style={{ color: "white", fontSize: 8, fontWeight: "600" }} numberOfLines={1}>{idToName[img.uploadedBy] || img.uploaderName || "Member"}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      {images.length === 0 && (
        <Text style={{ color: "#64748b", fontSize: 11 }}>No bill images yet. Tap "Add" to upload proof of payment.</Text>
      )}

      {/* Fullscreen image viewer */}
      <Modal visible={!!viewImage} transparent animationType="fade" onRequestClose={() => setViewImage(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "center", alignItems: "center" }}>
          <TouchableOpacity style={{ position: "absolute", inset: 0 }} activeOpacity={1} onPress={() => setViewImage(null)} />
          {viewImage && (
            <>
              <Image
                source={{ uri: viewImage.url }}
                style={{ width: "92%", height: "70%", borderRadius: 14 }}
                resizeMode="contain"
              />
              <View style={{ marginTop: 14, alignItems: "center", gap: 4 }}>
                <Text style={{ color: "white", fontWeight: "700", fontSize: 14 }}>{idToName[viewImage.uploadedBy] || viewImage.uploaderName || "Member"}</Text>
                <Text style={{ color: "#94a3b8", fontSize: 12 }}>
                  {viewImage.uploadedAt ? new Date(viewImage.uploadedAt).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" }) : ""}
                </Text>
              </View>
              {(viewImage.uploadedBy === currentUserId || isCreator) && (
                <TouchableOpacity
                  onPress={() => { setViewImage(null); handleDelete(viewImage._id); }}
                  style={{ marginTop: 20, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FEE2E2", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 }}
                >
                  <Ionicons name="trash-outline" size={16} color="#EF4444" />
                  <Text style={{ color: "#EF4444", fontWeight: "700" }}>Delete</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setViewImage(null)}
                style={{ position: "absolute", top: 16, right: 16, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close" size={20} color="white" />
              </TouchableOpacity>
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}

// ============ Group Detail Screen ============
function GroupDetail({ group: initialGroup, onBack, currentUsername, backendUser, onQuickAddExpense, deviceContacts = [], loadDeviceContacts }) {
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const addExpenseScrollRef = useRef(null);
  const editExpenseScrollRef = useRef(null);
  const addNotesFieldY = useRef(0);
  const editNotesFieldY = useRef(0);
  const [group, setGroup] = useState(initialGroup);
  const [balances, setBalances] = useState([]);
  const [debts, setDebts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState("expenses");
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addMemberTargetExpenseId, setAddMemberTargetExpenseId] = useState(null);
  const [showAddPeopleContacts, setShowAddPeopleContacts] = useState(false);
  const [addPeopleSearch, setAddPeopleSearch] = useState("");
  const [selectedAddContacts, setSelectedAddContacts] = useState([]);
  const [addingPeople, setAddingPeople] = useState(false);
  const [showSettle, setShowSettle] = useState(false);
  const [showMarkReceived, setShowMarkReceived] = useState(false);
  const [markReceived, setMarkReceived] = useState({ userId: "", name: "", amount: 0 });
  const [settleSuccess, setSettleSuccess] = useState(null);
  const [addingExpense, setAddingExpense] = useState(false);
  const [addingMember, setAddingMember] = useState(false);
  const [settling, setSettling] = useState(false);
  const [expForm, setExpForm] = useState({
    description: "",
    amount: "",
    paidByUserId: "",
    splitMethod: "equal",
    splitAmongUserIds: [],
    exactSplits: {},
    percentageSplits: {},
    sharesSplits: {},
    notes: "",
  });
  const [expDate, setExpDate] = useState(new Date());
  const [showExpDatePicker, setShowExpDatePicker] = useState(false);
  const [useCustomDate, setUseCustomDate] = useState(false);

  // Edit expense
  const [showEditExpense, setShowEditExpense] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [editExpForm, setEditExpForm] = useState({
    description: "",
    amount: "",
    paidByUserId: "",
    splitMethod: "equal",
    splitAmongUserIds: [],
    exactSplits: {},
    percentageSplits: {},
    sharesSplits: {},
    notes: "",
  });
  const [editExpCategory, setEditExpCategory] = useState("other");
  const [editExpDate, setEditExpDate] = useState(new Date());
  const [showEditExpDatePicker, setShowEditExpDatePicker] = useState(false);
  const [editingExp, setEditingExp] = useState(false);

  const expenseModalActive = showAddExpense || showEditExpense;
  const expenseModalKeyboardHeight = expenseModalActive ? keyboardInset : 0;
  const {
    sheetMaxHeight: expenseSheetMaxHeight,
    scrollMaxHeight: expenseScrollMaxHeight,
  } = getExpenseSheetLayout(expenseModalKeyboardHeight, insets.bottom, insets.top);

  // Expense search/filter
  const [expenseSearch, setExpenseSearch] = useState("");
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState("all");

  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [settleForm, setSettleForm] = useState({ fromUserId: "", toUserId: "", amount: "" });
  const [scanning, setScanning] = useState(false);
  const [showGroupReceiptScanner, setShowGroupReceiptScanner] = useState(false);
  const [expCategory, setExpCategory] = useState("general");
  const [realNames, setRealNames] = useState({});

  // Edit group
  const [showEditGroup, setShowEditGroup] = useState(false);
  const [editGroupForm, setEditGroupForm] = useState({ name: "", description: "", currency: "USD", category: "general" });
  const [savingEditGroup, setSavingEditGroup] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [simplifyDebts, setSimplifyDebts] = useState(!!initialGroup?.simplifyDebts);
  const [leavingGroup, setLeavingGroup] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [memberActionRow, setMemberActionRow] = useState(null);
  const [removingMember, setRemovingMember] = useState(false);
  const [hotToast, setHotToast] = useState({ visible: false, message: "", tone: "hot" });

  const showHotToast = useCallback((message, tone = "hot") => {
    setHotToast({ visible: true, message, tone });
  }, []);

  // Invite / QR
  const [showInvite, setShowInvite] = useState(false);
  const [inviteLink, setInviteLink] = useState("");

  const resetExpenseForm = () => {
    setExpForm({
      description: "",
      amount: "",
      paidByUserId: "",
      splitMethod: "equal",
      splitAmongUserIds: [],
      exactSplits: {},
      percentageSplits: {},
      sharesSplits: {},
      notes: "",
    });
    setExpCategory(defaultExpenseCategoryForGroup(group.category));
    setExpDate(new Date());
    setUseCustomDate(false);
    setShowExpDatePicker(false);
  };

  const handleGroupReceiptConfirm = (scanned) => {
    if (!scanned) return;
    const description = String(scanned.description || "").trim();
    const amount = scanned.amount ? String(scanned.amount) : "";
    setExpForm((prev) => ({
      ...prev,
      ...(description ? { description } : {}),
      ...(amount ? { amount } : {}),
    }));
    if (scanned.category) setExpCategory(normalizeExpenseCategory(scanned.category));
    const parsedDate = parseReceiptDate(scanned.date);
    if (parsedDate) {
      setExpDate(parsedDate);
      setUseCustomDate(true);
    }
    setShowGroupReceiptScanner(false);
    setScanning(false);
  };

  const handleScanReceipt = () => {
    setShowGroupReceiptScanner(true);
  };

  const isCreator = group.createdBy === (backendUser?._id || backendUser?.id);

  const openEditGroup = () => {
    setEditGroupForm({ name: group.name, description: group.description || "", currency: group.currency || "USD", category: group.category || "general" });
    setShowEditGroup(true);
  };

  const openGroupSettings = () => setShowGroupSettings(true);

  const handleEditGroup = async () => {
    if (!editGroupForm.name.trim()) return Alert.alert("Error", "Group name is required");
    setSavingEditGroup(true);
    try {
      const res = await updateGroupAPI(group._id, editGroupForm);
      if (res.group) setGroup(res.group);
      setShowEditGroup(false);
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to update group");
    } finally { setSavingEditGroup(false); }
  };

  const handleToggleSimplifyDebts = async (value) => {
    setSimplifyDebts(value);
    setGroup((prev) => ({ ...prev, simplifyDebts: value }));
    try {
      const res = await updateGroupAPI(group._id, { simplifyDebts: value });
      if (res?.balances) setBalances(res.balances);
      if (res?.debts) setDebts(res.debts);
      if (res?.group) {
        setGroup((prev) => ({
          ...prev,
          ...res.group,
          simplifyDebts:
            typeof res.group.simplifyDebts === "boolean" ? res.group.simplifyDebts : value,
        }));
        if (typeof res.group.simplifyDebts === "boolean") {
          setSimplifyDebts(res.group.simplifyDebts);
        }
      }
      const before = computeDetailedDebtsFromGroup(group).length;
      const after = value
        ? computeSimplifiedDebtsFromBalances(balances).length
        : before;
      showHotToast(
        value
          ? `Simplified: ${before} → ${after} repayment${after === 1 ? "" : "s"}`
          : `Exact debts: ${before} repayment${before === 1 ? "" : "s"}`,
        "info"
      );
    } catch {
      const before = computeDetailedDebtsFromGroup(group).length;
      const after = value
        ? computeSimplifiedDebtsFromBalances(balances).length
        : before;
      showHotToast(
        value
          ? `Simplified on device: ${before} → ${after} repayment${after === 1 ? "" : "s"}`
          : `Exact debts on device: ${before} repayment${before === 1 ? "" : "s"}`,
        "info"
      );
    }
  };

  const handleLeaveGroup = () => {
    if (isCreator) {
      showHotToast("Group creator cannot leave or be removed");
      return;
    }
    setShowLeaveConfirm(true);
  };

  const handleDeleteThisGroup = () => {
    const hasOpenBalances =
      (balances || []).some((b) => Math.abs(Number(b.balance) || 0) > 0.01) ||
      (debts || []).some((d) => Number(d.amount) > 0.01);
    if (hasOpenBalances) {
      showHotToast("Settle all balances before you can delete this group");
      return;
    }
    setShowDeleteConfirm(true);
  };

  const confirmLeaveGroup = async () => {
    if (leavingGroup) return;
    setLeavingGroup(true);
    try {
      const selfId = String(backendUser?._id || backendUser?.id || "");
      if (!selfId) throw new Error("Missing user");
      await removeMemberAPI(group._id, selfId);
      setShowLeaveConfirm(false);
      setShowGroupSettings(false);
      onBack?.();
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to leave group");
    } finally {
      setLeavingGroup(false);
    }
  };

  const confirmDeleteGroup = async () => {
    if (deletingGroup) return;
    setDeletingGroup(true);
    try {
      await deleteGroupAPI(group._id);
      setShowDeleteConfirm(false);
      setShowGroupSettings(false);
      onBack?.();
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to delete group");
    } finally {
      setDeletingGroup(false);
    }
  };

  const openInvite = () => {
    const link = createGroupShareLink(group.shareId);
    setInviteLink(link);
    setShowInvite(true);
  };

  const handleShareLink = async () => {
    try {
      await shareTricountGroupInvite({
        title: group?.name || "Split bill invite",
        groupName: group?.name || "my group",
        shareId: group?.shareId,
      });
    } catch { /* dismissed */ }
  };

  const handleRemoveMember = (member, { confirm = true } = {}) => {
    const memberId = member.userId || member._id;
    const memberName = member.name;
    const doRemove = async () => {
      if (removingMember) return;
      setRemovingMember(true);
        try {
          const res = await removeMemberAPI(group._id, memberId);
          if (res.group) setGroup(res.group);
        setMemberActionRow(null);
        } catch (err) {
          Alert.alert("Error", err?.response?.data?.message || "Failed to remove member");
      } finally {
        setRemovingMember(false);
      }
    };
    if (!confirm) {
      doRemove();
      return;
    }
    Alert.alert("Remove Member", `Remove ${memberName} from this group?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: doRemove },
    ]);
  };

  const applyResponse = (res) => {
    if (res.group) {
      setGroup((prev) => ({
        ...prev,
        ...res.group,
        simplifyDebts:
          typeof res.group.simplifyDebts === "boolean"
            ? res.group.simplifyDebts
            : prev?.simplifyDebts,
      }));
    }
    if (res.balances) setBalances(res.balances);
    if (res.debts) setDebts(res.debts);
  };

  const refreshGroup = async (groupId = group?._id || initialGroup?._id) => {
    if (!groupId) return;
    setLoading(true);
    try {
      const res = await getGroupByIdAPI(groupId);
      applyResponse(res);
    } catch {} finally { setLoading(false); }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await getGroupByIdAPI(group?._id || initialGroup?._id);
      applyResponse(res);
    } catch {} finally { setRefreshing(false); }
  };

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(CONTACTS_BG);
  }, []);

  useEffect(() => {
    if (!initialGroup?._id) return;
    setGroup(initialGroup);
    setSimplifyDebts(!!initialGroup?.simplifyDebts);
    refreshGroup(initialGroup._id);
  }, [initialGroup?._id]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (showAddPeopleContacts) {
        setShowAddPeopleContacts(false);
        setAddPeopleSearch("");
        setSelectedAddContacts([]);
        return true;
      }
      if (showGroupSettings) {
        setShowGroupSettings(false);
        return true;
      }
      onBack?.();
      return true;
    });
    return () => sub.remove();
  }, [showGroupSettings, showAddPeopleContacts, onBack]);

  const openAddPeopleContacts = useCallback(() => {
    setAddPeopleSearch("");
    setSelectedAddContacts([]);
    setShowAddPeopleContacts(true);
    if (typeof loadDeviceContacts === "function") {
      loadDeviceContacts({ requestIfNeeded: true }).catch(() => {});
    }
  }, [loadDeviceContacts]);

  const members = group.members || [];
  const expenses = group.expenses || [];
  const settlements = group.settlements || [];

  // Fetch real usernames from auth-service for all members
  useEffect(() => {
    const realUserIds = (members || [])
      .map((m) => m.userId)
      .filter((uid) => uid && !uid.startsWith("guest_") && !uid.startsWith("member_"));
    if (!realUserIds.length) return;
    getUsersByIdsAPI(realUserIds)
      .then((res) => {
        // API may return { userId: profile } directly or { data: { userId: profile } }
        const profiles = res?.data || res || {};
        if (typeof profiles !== "object" || Array.isArray(profiles)) return;
        const map = {};
        Object.entries(profiles).forEach(([uid, p]) => {
          if (!p || typeof p !== "object") return;
          const name = p.username || p.fullname || p.name;
          if (name) map[uid] = name;
        });
        if (Object.keys(map).length) setRealNames((prev) => ({ ...prev, ...map }));
      })
      .catch(() => {});
  }, [members.length]);

  // Poll every 12 seconds to pick up new members joining via QR
  useEffect(() => {
    if (!group._id) return;
    const interval = setInterval(() => {
      getGroupByIdAPI(group._id)
        .then((res) => { if (res) applyResponse(res); })
        .catch(() => {});
    }, 12000);
    return () => clearInterval(interval);
  }, [group._id]);

  // Maps ANY identifier (userId, _id, both as strings) → member name
  // Resolve the best display name for a userId — real profile name takes priority
  const resolveName = (userId, fallback) => {
    if (userId && realNames[String(userId)]) return realNames[String(userId)];
    return fallback || userId || "Member";
  };

  const idToName = useMemo(() => {
    const map = {};
    members.forEach((m) => {
      const name = resolveName(m.userId, m.name);
      if (m.userId) map[String(m.userId)] = name;
      if (m._id)    map[String(m._id)]    = name;
    });
    return map;
  }, [members, realNames]);

  // Returns the real member ID to use (userId if present, otherwise _id)
  const memberId = (m) => m.userId || m._id || m.name;

  // Resolve any paidBy value → display name
  const resolvePayer = (paidBy) => {
    if (!paidBy) return null;
    if (typeof paidBy === "object") {
      return paidBy.name
        || idToName[String(paidBy.userId || "")]
        || idToName[String(paidBy._id    || "")]
        || null;
    }
    return idToName[String(paidBy)] || paidBy;
  };

  // Resolve splits → [{name, amount|null, percentage|null}]
  const resolveSplits = (splits) => {
    if (!splits?.length) return [];
    return splits
      .map((s) => ({
        name: s.name
          || idToName[String(s.userId || "")]
          || idToName[String(s._id    || "")]
          || null,
        amount:     s.amount     ?? null,
        percentage: s.percentage ?? null,
      }))
      .filter((s) => s.name);
  };

  const calcBalances = () => {
    const balMap = {};
    members.forEach((m) => { balMap[m.name] = 0; });

    expenses.forEach((exp) => {
      const total = exp.amount || 0;
      const payerName = resolvePayer(exp?.paidBy);

      // Credit the payer — they are owed this amount
      if (payerName && payerName in balMap) {
        balMap[payerName] += total;
      }

      const resolved = resolveSplits(exp.splits);
      const legacy = exp?.splitAmong || [];

      if (resolved.length > 0) {
        const hasExact = resolved.some((s) => s.amount !== null && s.amount !== undefined);
        const hasPercent = !hasExact && resolved.some((s) => s.percentage !== null);

        if (hasExact) {
          // Exact amounts provided per split
          resolved.forEach(({ name, amount }) => {
            if (name in balMap) balMap[name] -= amount || 0;
          });
        } else if (hasPercent) {
          resolved.forEach(({ name, percentage }) => {
            if (name in balMap) balMap[name] -= (total * (percentage || 0)) / 100;
          });
        } else {
          // Equal split — divide evenly
          const share = total / resolved.length;
          resolved.forEach(({ name }) => {
            if (name in balMap) balMap[name] -= share;
          });
        }
      } else if (legacy.length > 0) {
        // Legacy string-array format
        const share = total / legacy.length;
        legacy.forEach((name) => {
          if (name in balMap) balMap[name] -= share;
        });
      }
    });

    // Apply recorded settlements
    settlements.forEach((s) => {
      const from = s.fromName || s.from;
      const to = s.toName || s.to;
      if (from in balMap) balMap[from] += s.amount || 0;
      if (to in balMap) balMap[to] -= s.amount || 0;
    });

    return balMap;
  };

  const buildSplitsFromForm = (form, selectedUserIds, totalAmount) => {
    let splitMethod = form.splitMethod;
    let splits = [];

    if (splitMethod === "equal") {
      splits = selectedUserIds.map((uid) => ({ userId: uid }));
    } else if (splitMethod === "exact") {
      splits = selectedUserIds.map((uid) => ({
        userId: uid,
        amount: parseFloat(form.exactSplits[uid] || "0"),
      }));
      if (splits.some((s) => !Number.isFinite(s.amount) || s.amount < 0)) {
        return { error: "All exact split values must be valid amounts" };
      }
      const sumExact = splits.reduce((sum, s) => sum + s.amount, 0);
      if (Math.abs(sumExact - totalAmount) > 0.02) {
        return { error: `Exact split total must match expense amount (${totalAmount.toFixed(2)})` };
      }
    } else if (splitMethod === "percentage") {
      splits = selectedUserIds.map((uid) => ({
        userId: uid,
        percentage: parseFloat(form.percentageSplits[uid] || "0"),
      }));
      if (splits.some((s) => !Number.isFinite(s.percentage) || s.percentage < 0)) {
        return { error: "All percentage values must be valid numbers" };
      }
      const pctTotal = splits.reduce((sum, s) => sum + s.percentage, 0);
      if (Math.abs(pctTotal - 100) > 0.5) {
        return { error: "Percentages must add up to 100" };
      }
    } else if (splitMethod === "shares") {
      const rawShares = selectedUserIds.map((uid) => ({
        userId: uid,
        shares: parseInt(form.sharesSplits[uid] || "1", 10) || 1,
      }));
      const totalShares = rawShares.reduce((s, r) => s + r.shares, 0);
      splits = rawShares.map((r) => ({
        userId: r.userId,
        amount: Math.round((r.shares / totalShares) * totalAmount * 100) / 100,
      }));
      splitMethod = "exact";
    }

    return { splitMethod, splits };
  };

  const handleAddExpense = async () => {
    const validationIssue = getExpenseValidationIssue(expForm, group.currency);
    if (validationIssue) {
      showExpenseValidationAlert(validationIssue);
      return;
    }

    const totalAmount = parseFloat(expForm.amount);

    const selectedUserIds = expForm.splitAmongUserIds.length > 0
      ? expForm.splitAmongUserIds
      : members.map(memberId);

    if (selectedUserIds.length === 0) {
      Alert.alert("Split required", "Add at least one member to split this expense.");
      return;
    }

    const result = buildSplitsFromForm(expForm, selectedUserIds, totalAmount);
    if (result.error) {
      Alert.alert("Check the split", result.error);
      return;
    }

    setAddingExpense(true);
    try {
      const res = await addExpenseAPI(group._id, {
        description: expForm.description.trim(),
        amount: totalAmount,
        paidByUserId: expForm.paidByUserId,
        splitMethod: result.splitMethod,
        splits: result.splits,
        category: normalizeExpenseCategory(
          expCategory === "other"
            ? inferExpenseCategoryFromText(expForm.description, expForm.notes)
            : expCategory,
        ),
        notes: expForm.notes.trim() || undefined,
        date: useCustomDate ? expDate.toISOString() : undefined,
      });
      applyResponse(res);
      setShowAddExpense(false);
      resetExpenseForm();
      showLocalNotification({
        title: "Expense Added",
        body: `${expForm.description.trim()} · ${formatCurrency(totalAmount, group.currency)}`,
        channelId: "groups",
      }).catch(() => {});
    } catch (err) {
      Alert.alert("Could not add expense", getErrorMessage(err, "Something went wrong. Please try again."));
    } finally { setAddingExpense(false); }
  };

  const openEditExpense = (exp) => {
    const selectedIds = (exp.splits || []).map((s) => s.userId).filter(Boolean);
    const exactMap = {};
    const pctMap = {};
    const sharesMap = {};
    if (exp.splitMethod === "exact") {
      (exp.splits || []).forEach((s) => { if (s.userId) exactMap[s.userId] = String(s.amount || ""); });
    } else if (exp.splitMethod === "percentage") {
      (exp.splits || []).forEach((s) => { if (s.userId) pctMap[s.userId] = String(s.percentage || ""); });
    } else if (exp.splitMethod === "shares") {
      (exp.splits || []).forEach((s) => {
        if (s.userId && s.shares != null) sharesMap[s.userId] = String(s.shares);
      });
    }
    setEditExpForm({
      description: exp.description || "",
      amount: String(exp.amount || ""),
      paidByUserId: exp.paidBy?.userId || exp.paidBy || "",
      splitMethod: exp.splitMethod || "equal",
      splitAmongUserIds: selectedIds,
      exactSplits: exactMap,
      percentageSplits: pctMap,
      sharesSplits: sharesMap,
      notes: exp.notes || "",
    });
    setEditExpCategory(normalizeExpenseCategory(exp.category || group.category));
    const dateVal = exp.expenseDate || exp.createdAt;
    setEditExpDate(dateVal ? new Date(dateVal) : new Date());
    setEditingExpense(exp);
    setShowEditExpense(true);
  };

  const handleEditExpense = async () => {
    const validationIssue = getExpenseValidationIssue(editExpForm, group.currency);
    if (validationIssue) {
      showExpenseValidationAlert(validationIssue);
      return;
    }
    const totalAmount = parseFloat(editExpForm.amount);
    const selectedUserIds = editExpForm.splitAmongUserIds.length > 0
      ? editExpForm.splitAmongUserIds
      : members.map(memberId);
    if (selectedUserIds.length === 0) {
      Alert.alert("Split required", "Add at least one member to split this expense.");
      return;
    }
    const result = buildSplitsFromForm(editExpForm, selectedUserIds, totalAmount);
    if (result.error) {
      Alert.alert("Check the split", result.error);
      return;
    }

    setEditingExp(true);
    try {
      const res = await editExpenseAPI(group._id, editingExpense._id, {
        description: editExpForm.description.trim(),
        amount: totalAmount,
        paidByUserId: editExpForm.paidByUserId,
        splitMethod: result.splitMethod,
        splits: result.splits,
        category: normalizeExpenseCategory(editExpCategory),
        notes: editExpForm.notes.trim() || undefined,
        date: editExpDate.toISOString(),
      });
      applyResponse(res);
      setShowEditExpense(false);
      setEditingExpense(null);
    } catch (err) {
      Alert.alert("Could not update expense", getErrorMessage(err, "Something went wrong. Please try again."));
    } finally { setEditingExp(false); }
  };

  const handleAddMember = async () => {
    if (!memberName.trim()) return;
    setAddingMember(true);
    try {
      // Step 1: add member to the group
      const memberRes = await addMemberAPI(group._id, { name: memberName.trim(), email: memberEmail.trim() || undefined });
      applyResponse(memberRes);

      // Step 2: if triggered from an expense card, re-split that expense to include the new member
      if (addMemberTargetExpenseId && memberRes.group) {
        const updatedGroup = memberRes.group;
        const targetExp = updatedGroup.expenses?.find((e) => String(e._id) === String(addMemberTargetExpenseId));
        const newMember = updatedGroup.members?.find((m) => m.name === memberName.trim());

        if (targetExp && newMember) {
          const existingUserIds = (targetExp.splits || []).map((s) => s.userId);
          const allUserIds = [...new Set([...existingUserIds, newMember.userId])];

          const editRes = await editExpenseAPI(group._id, addMemberTargetExpenseId, {
            splitMethod: "equal",
            splits: allUserIds.map((uid) => ({ userId: uid })),
            amount: targetExp.amount,
            paidByUserId: targetExp.paidBy?.userId,
          });
          applyResponse(editRes);
        }
      }

      setShowAddMember(false);
      setMemberName("");
      setMemberEmail("");
      setAddMemberTargetExpenseId(null);
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to add member");
    } finally { setAddingMember(false); }
  };

  const isContactAlreadyInGroup = useCallback((contact) => {
    return (group.members || []).some((m) => {
      const mName = String(m.name || "").trim().toLowerCase();
      const cName = String(contact.name || "").trim().toLowerCase();
      if (mName && cName && mName === cName) return true;
      if (contact.phone && (m.phone || m.phoneNumber) && phonesMatch(contact.phone, m.phone || m.phoneNumber)) return true;
      if (contact.email && m.email && String(m.email).toLowerCase() === String(contact.email).toLowerCase()) return true;
      return false;
    });
  }, [group.members]);

  const addPeopleContactList = useMemo(() => {
    const q = addPeopleSearch.trim().toLowerCase();
    const digits = addPeopleSearch.replace(/\D/g, "");
    return (deviceContacts || []).filter((c) => {
      if (isContactAlreadyInGroup(c)) return false;
      if (!q && !digits) return true;
      const name = String(c.name || "").toLowerCase();
      const phone = String(c.phone || "");
      const email = String(c.email || "").toLowerCase();
      return (
        name.includes(q) ||
        email.includes(q) ||
        (digits && normalizePhoneDigits(phone).includes(digits))
      );
    });
  }, [deviceContacts, addPeopleSearch, isContactAlreadyInGroup]);

  const toggleAddPeopleContact = useCallback((contact) => {
    setSelectedAddContacts((prev) => {
      const exists = prev.some((c) => c.id === contact.id);
      if (exists) return prev.filter((c) => c.id !== contact.id);
      return [...prev, contact];
    });
  }, []);

  const handleAddSelectedPeople = async () => {
    if (!selectedAddContacts.length || addingPeople) return;
    setAddingPeople(true);
    try {
      let lastRes = null;
      for (const contact of selectedAddContacts) {
        lastRes = await addMemberAPI(group._id, {
          name: contact.name,
          email: contact.email || undefined,
          phone: contact.phone || undefined,
        });
      }
      if (lastRes) applyResponse(lastRes);
      setShowAddPeopleContacts(false);
      setSelectedAddContacts([]);
      setAddPeopleSearch("");
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to add people");
    } finally {
      setAddingPeople(false);
    }
  };

  const handleSettle = async () => {
    if (!settleForm.fromUserId || !settleForm.toUserId || !settleForm.amount) {
      Alert.alert("Error", "All settlement fields are required"); return;
    }
    setSettling(true);
    try {
      const amount = parseFloat(settleForm.amount);
      const fromName = idToName[settleForm.fromUserId] || settleForm.fromUserId;
      const toName = idToName[settleForm.toUserId] || settleForm.toUserId;
      const res = await addSettlementAPI(group._id, {
        fromUserId: settleForm.fromUserId,
        toUserId: settleForm.toUserId,
        amount,
      });
      applyResponse(res);
      setShowSettle(false);
      setSettleForm({ fromUserId: "", toUserId: "", amount: "" });
      showLocalNotification({
        title: "Settlement Recorded",
        body: `${fromName} paid ${toName} · ${formatCurrency(amount, group.currency)}`,
        channelId: "groups",
      }).catch(() => {});
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to record settlement"));
    } finally { setSettling(false); }
  };

  const openMarkReceived = (row) => {
    setMarkReceived({
      userId: row.userId,
      name: row.name,
      amount: Number(row.amount) || 0,
    });
    setShowMarkReceived(true);
  };

  const confirmMarkReceived = async () => {
    if (!markReceived.userId || !(markReceived.amount > 0)) return;
    setSettling(true);
    try {
      const amount = markReceived.amount;
      const name = markReceived.name;
      const res = await addSettlementAPI(group._id, {
        fromUserId: markReceived.userId,
        toUserId: String(backendUser?._id || backendUser?.id || ""),
        amount,
      });
      applyResponse(res);
      setShowMarkReceived(false);
      setMarkReceived({ userId: "", name: "", amount: 0 });
      playSuccessSound();
      setSettleSuccess({
        title: formatCurrency(amount, group.currency),
        subtitle: `Settled with ${name}`,
      });
      showLocalNotification({
        title: "Marked as Received",
        body: `Received ${formatCurrency(amount, group.currency)} from ${name}`,
        channelId: "groups",
      }).catch(() => {});
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to mark as received"));
    } finally {
      setSettling(false);
    }
  };

  const handleDeleteExpense = (expId) => {
    Alert.alert("Delete Expense", "Delete this expense?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          const res = await deleteExpenseAPI(group._id, expId);
          applyResponse(res);
        } catch { Alert.alert("Error", "Failed to delete expense"); }
      }}
    ]);
  };

  const totalExpenses = expenses.reduce((s, e) => s + (e.amount || 0), 0);
  const categoryColor = CATEGORY_COLORS[group.category] || "#6B7280";
  // Never flash the legacy group chrome while the detail fetch is in flight.
  const showGroupBootLoader = loading;
  const isGroupExpenseEmpty = !loading && (group.expenses || []).length === 0;
  const myMemberId = String(backendUser?._id || backendUser?.id || "");

  const groupHomeSummary = useMemo(() => {
    const mine = balances.find((b) => String(b.userId) === myMemberId);
    const bal = Number(mine?.balance) || 0;
    const willGet = bal > 0.01 ? bal : 0;
    const needPay = bal < -0.01 ? Math.abs(bal) : 0;
    return {
      willGet,
      needPay,
      allSettled: willGet < 0.01 && needPay < 0.01 && (expenses.length > 0 || settlements.length > 0),
      memberCount: members.length,
    };
  }, [balances, myMemberId, expenses.length, settlements.length, members.length]);

  const displayDebts = useMemo(() => {
    if (simplifyDebts) {
      // Prefer live balances; fall back to balances derived from detailed nets.
      if (balances?.length) return computeSimplifiedDebtsFromBalances(balances);
      const detailed = computeDetailedDebtsFromGroup(group);
      const net = new Map();
      detailed.forEach((d) => {
        const from = String(d.fromUserId);
        const to = String(d.toUserId);
        const amt = Number(d.amount) || 0;
        net.set(from, (net.get(from) || 0) - amt);
        net.set(to, (net.get(to) || 0) + amt);
      });
      const derived = [...net.entries()].map(([userId, balance]) => ({
        userId,
        name: members.find((m) => String(m.userId || m._id || "") === userId)?.name || "Member",
        balance: Math.round(balance * 100) / 100,
      }));
      return computeSimplifiedDebtsFromBalances(derived);
    }
    return computeDetailedDebtsFromGroup(group);
  }, [simplifyDebts, balances, group, members]);

  const suggestedRepayments = useMemo(() => {
    return (displayDebts || [])
      .filter((d) => Number(d.amount) > 0.01)
      .map((d) => {
        const fromId = String(d.fromUserId || "");
        const toId = String(d.toUserId || "");
        const fromName = fromId === myMemberId ? "You" : (resolveName(fromId, d.fromName) || d.fromName || "Member");
        const toName = toId === myMemberId ? "You" : (resolveName(toId, d.toName) || d.toName || "Member");
        return {
          key: `${fromId}-${toId}-${d.amount}`,
          text: `${fromName} pays ${toName}`,
          amount: formatCurrency(d.amount, group.currency),
        };
      });
  }, [displayDebts, myMemberId, realNames, group.currency]);

  const memberDebtRows = useMemo(() => {
    const debtMap = new Map();
    displayDebts.forEach((d) => {
      const fromId = String(d.fromUserId || "");
      const toId = String(d.toUserId || "");
      const amount = Number(d.amount) || 0;
      if (amount < 0.01) return;
      if (toId === myMemberId && fromId && fromId !== myMemberId) {
        const prev = debtMap.get(fromId) || { amount: 0, owesYou: true };
        prev.amount = Math.round((prev.amount + amount) * 100) / 100;
        prev.owesYou = true;
        debtMap.set(fromId, prev);
      } else if (fromId === myMemberId && toId && toId !== myMemberId) {
        const prev = debtMap.get(toId) || { amount: 0, owesYou: false };
        prev.amount = Math.round((prev.amount + amount) * 100) / 100;
        prev.owesYou = false;
        debtMap.set(toId, prev);
      }
    });

    return members
      .map((m, index) => {
        const userId = String(m.userId || m._id || "");
        if (!userId || userId === myMemberId) return null;
        const name = resolveName(userId, m.name) || m.name || "Member";
        const debt = debtMap.get(userId);
        if (debt && debt.amount > 0.01) {
          return {
            key: `debt-${userId}`,
            userId,
            name,
            amount: debt.amount,
            owesYou: debt.owesYou,
            settled: false,
          };
        }
        return {
          key: `ok-${userId}-${index}`,
          userId,
          name,
          amount: 0,
          owesYou: false,
          settled: true,
        };
      })
      .filter(Boolean);
  }, [displayDebts, myMemberId, realNames, members]);

  const settingsMemberRows = useMemo(() => {
    return members
      .map((m, index) => {
        const userId = String(m.userId || m._id || `m-${index}`);
        const isYou = !!myMemberId && userId === myMemberId;
        if (isYou) return null;
        const name = resolveName(userId, m.name) || m.name || "Member";
        const matched = findDeviceContact(
          { ...m, name, phone: m.phone || m.phoneNumber, email: m.email },
          deviceContacts
        );
        const phone =
          m.phone ||
          m.phoneNumber ||
          matched?.phone ||
          m.email ||
          matched?.email ||
          "";
        const photoUri = resolvePersonPhotoUri({
          person: {
            ...m,
            name,
            phone: m.phone || matched?.phone,
            email: m.email || matched?.email,
            imageUri: matched?.imageUri,
          },
          contacts: deviceContacts,
          selfId: myMemberId,
          backendUser,
        });
        return {
          key: `settings-m-${userId}-${index}`,
          userId,
          member: m,
          name,
          subtitle: phone ? String(phone).replace(/\s+/g, "") : "",
          isYou: false,
          photoUri,
        };
      })
      .filter(Boolean);
  }, [members, deviceContacts, myMemberId, backendUser, realNames]);

  const historySections = useMemo(() => {
    const emojiFor = (cat = "") => {
      const key = String(cat || "").toLowerCase();
      const map = {
        food: "🍔",
        groceries: "🥬",
        travel: "🧳",
        housing: "🏠",
        shopping: "🛒",
        entertainment: "🍿",
        general: "🧾",
        other: "🧾",
      };
      return map[key] || QUICK_EXPENSE_CATEGORIES.find((c) => c.api === key)?.emoji || "🧾";
    };
    const monthTitle = (d) => {
      try {
        return new Date(d).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      } catch {
        return "History";
      }
    };
    const dayLabel = (d) => {
      try {
        return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
      } catch {
        return "";
      }
    };
    const items = [];
    expenses.forEach((exp) => {
      const paidById = String(exp.paidBy?.userId || exp.paidBy || "");
      const iPaid = paidById === myMemberId;
      const mySplit = (exp.splits || []).find((s) => String(s.userId) === myMemberId);
      const myShare = Number(mySplit?.amount);
      const share =
        Number.isFinite(myShare)
          ? myShare
          : (exp.splits || []).length
            ? (Number(exp.amount) || 0) / (exp.splits || []).length
            : 0;
      const paidAmt = iPaid ? Number(exp.amount) || 0 : 0;
      const net = Math.round((paidAmt - share) * 100) / 100;
      const payerName = iPaid ? "You" : (resolvePayer(exp.paidBy) || "Someone");
      const when = exp.expenseDate || exp.createdAt || exp.date;
      items.push({
        id: `exp-${exp._id}`,
        sort: new Date(when || 0).getTime(),
        month: monthTitle(when || Date.now()),
        dateLabel: dayLabel(when || Date.now()),
        emoji: emojiFor(exp.category),
        title: `${exp.description || "Expense"} • ${payerName} added ${formatCurrency(exp.amount, group.currency)}`,
        sideLabel: Math.abs(net) < 0.01 ? "" : net > 0 ? "You will get" : "You need to pay",
        sideAmount:
          Math.abs(net) < 0.01 ? "" : formatCurrency(Math.abs(net), group.currency),
        sideColor: Math.abs(net) < 0.01 ? "#8E8E93" : net > 0 ? "#22C55E" : "#EF4444",
        kind: "expense",
      });
    });
    settlements.forEach((s, i) => {
      const fromId = String(s.fromUserId || "");
      const toId = String(s.toUserId || "");
      const when = s.createdAt || s.settledAt || s.date;
      const amount = Number(s.amount) || 0;
      if (toId === myMemberId && fromId !== myMemberId) {
        const fromName = resolveName(fromId, s.fromName) || "Member";
        items.push({
          id: `set-${s._id || i}`,
          sort: new Date(when || 0).getTime(),
          month: monthTitle(when || Date.now()),
          dateLabel: dayLabel(when || Date.now()),
          icon: "arrow-down-circle-outline",
          title: `${fromName} paid you`,
          sideLabel: "Marked as Received",
          sideAmount: formatCurrency(amount, group.currency),
          sideColor: "#22C55E",
          kind: "settlement",
        });
      } else if (fromId === myMemberId && toId !== myMemberId) {
        const toName = resolveName(toId, s.toName) || "Member";
        items.push({
          id: `set-${s._id || i}`,
          sort: new Date(when || 0).getTime(),
          month: monthTitle(when || Date.now()),
          dateLabel: dayLabel(when || Date.now()),
          icon: "arrow-up-circle-outline",
          title: `You paid ${toName}`,
          sideLabel: "Settled",
          sideAmount: formatCurrency(amount, group.currency),
          sideColor: "#22C55E",
          kind: "settlement",
        });
      }
    });
    if (group.createdAt) {
      items.push({
        id: "created",
        sort: new Date(group.createdAt).getTime(),
        month: monthTitle(group.createdAt),
        dateLabel: dayLabel(group.createdAt),
        icon: "people-outline",
        title: isCreator ? "You created the group" : "Group created",
        sideLabel: "",
        sideAmount: "",
        sideColor: "#8E8E93",
        kind: "meta",
      });
    }
    items.sort((a, b) => b.sort - a.sort);
    const sections = [];
    const map = new Map();
    items.forEach((item) => {
      if (!map.has(item.month)) {
        const section = { title: item.month, items: [] };
        map.set(item.month, section);
        sections.push(section);
      }
      map.get(item.month).items.push(item);
    });
    return sections;
  }, [expenses, settlements, myMemberId, group.currency, group.createdAt, isCreator, realNames, members]);

  const openAddExpenseFlow = () => {
    if (typeof onQuickAddExpense === "function") {
      onQuickAddExpense(group);
      return;
    }
    resetExpenseForm();
    setExpCategory(defaultExpenseCategoryForGroup(group.category));
    setShowAddExpense(true);
  };

  // Shared modal styles
  const modalSheetBottomPad = Math.max(40, insets.bottom + 24);
  const modalSheet = {
    backgroundColor: "#fff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: modalSheetBottomPad,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 24,
  };
  const modalHandle = { width: 40, height: 4, backgroundColor: "#E5E7EB", borderRadius: 2, alignSelf: "center", marginBottom: 20 };
  const modalTitle = { fontSize: 20, fontWeight: "800", color: "#111827", marginBottom: 18 };
  const modalLabel = { color: "#6B7280", fontSize: 11, fontWeight: "700", letterSpacing: 0.8, marginBottom: 8 };
  const modalInput = { backgroundColor: "#F9FAFB", borderRadius: 12, padding: 14, fontSize: 15, marginBottom: 16, color: "#111827", borderWidth: 1, borderColor: "#E5E7EB" };
  const modalButtons = { flexDirection: "row", gap: 12, marginTop: 4 };
  const modalCancelBtn = { flex: 1, backgroundColor: "#F3F4F6", borderRadius: 14, paddingVertical: 14, alignItems: "center" };
  const modalCancelText = { fontWeight: "600", color: "#6B7280", fontSize: 15 };
  const modalConfirmBtn = { flex: 1, backgroundColor: "#081126", borderRadius: 14, paddingVertical: 14, alignItems: "center", justifyContent: "center", minHeight: 48, shadowColor: "#081126", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 };
  const modalConfirmText = { fontWeight: "700", color: "#9AEA62", fontSize: 15 };

  const settingsRowDivider = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#2C2C2E" };

  return (
    <View style={{ flex: 1, backgroundColor: CONTACTS_BG }}>
      <HotTopToast
        visible={hotToast.visible}
        message={hotToast.message}
        tone={hotToast.tone}
        topInset={insets.top}
        onHide={() => setHotToast({ visible: false, message: "", tone: "hot" })}
      />
      {showAddPeopleContacts ? (
        <>
          <StatusBar barStyle="light-content" backgroundColor="#000" translucent />
          <View style={{ flex: 1, backgroundColor: "#000", paddingTop: insets.top }}>
            <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 }}>
            <TouchableOpacity
                onPress={() => {
                  setShowAddPeopleContacts(false);
                  setAddPeopleSearch("");
                  setSelectedAddContacts([]);
                }}
                hitSlop={12}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6, marginBottom: 2 }}
              >
                <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
              <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, lineHeight: 34, marginBottom: 14 }}>
                Select contacts to add
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: "#1C1C1E",
                  borderRadius: 24,
                  paddingHorizontal: 14,
                  height: 46,
                  marginBottom: 12,
                }}
              >
                <Ionicons name="search-outline" size={18} color="#8E8E93" style={{ marginRight: 10 }} />
                <TextInput
                  value={addPeopleSearch}
                  onChangeText={setAddPeopleSearch}
                  placeholder="Enter Name or Mobile Number"
                  placeholderTextColor="#636366"
                  style={{ flex: 1, color: "#fff", fontSize: 15 }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {!!addPeopleSearch && (
                  <TouchableOpacity onPress={() => setAddPeopleSearch("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color="#636366" />
                </TouchableOpacity>
              )}
            </View>
          </View>

            <View
              style={{
                flex: 1,
                marginHorizontal: 12,
                marginBottom: Math.max(insets.bottom, 12) + (selectedAddContacts.length ? 72 : 0),
                backgroundColor: "#1C1C1E",
                borderRadius: 16,
                overflow: "hidden",
              }}
            >
              <FlatList
                data={addPeopleContactList}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 12, flexGrow: addPeopleContactList.length ? undefined : 1 }}
                ListEmptyComponent={
                  <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28 }}>
                    <Text style={{ color: "#8E8E93", fontSize: 14, textAlign: "center" }}>
                      {deviceContacts.length
                        ? "No contacts match your search"
                        : "Allow contacts access to add people from your phone"}
                    </Text>
                    {!deviceContacts.length && typeof loadDeviceContacts === "function" ? (
              <TouchableOpacity
                        onPress={() => loadDeviceContacts({ requestIfNeeded: true })}
                        style={{
                          marginTop: 16,
                          backgroundColor: ACCENT_BLUE,
                          borderRadius: 22,
                          paddingHorizontal: 18,
                          paddingVertical: 10,
                        }}
                      >
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Allow Contacts</Text>
              </TouchableOpacity>
                    ) : null}
              </View>
                }
                renderItem={({ item: contact, index }) => {
                  const selected = selectedAddContacts.some((c) => c.id === contact.id);
                  return (
            <TouchableOpacity
                      onPress={() => toggleAddPeopleContact(contact)}
                      activeOpacity={0.7}
              style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                        gap: 14,
                        borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                        borderTopColor: "#2C2C2E",
                      }}
                    >
                      <PersonAvatar name={contact.name} uri={contact.imageUri} size={44} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }} numberOfLines={1}>
                          {contact.name}
                        </Text>
                        <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                          {contact.phone || contact.email || "No phone"}
            </Text>
          </View>
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          borderWidth: 2,
                          borderColor: selected ? ACCENT_BLUE : "#5C5C5C",
                          backgroundColor: selected ? ACCENT_BLUE : "transparent",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {selected ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                      </View>
                    </TouchableOpacity>
                  );
                }}
              />
        </View>

            {selectedAddContacts.length > 0 ? (
              <View
                style={{
                  position: "absolute",
                  left: 16,
                  right: 16,
                  bottom: Math.max(insets.bottom, 14),
                }}
              >
            <TouchableOpacity
                  onPress={handleAddSelectedPeople}
                  disabled={addingPeople}
                  activeOpacity={0.85}
                  style={{
                    backgroundColor: ACCENT_BLUE,
                    borderRadius: 28,
                    paddingVertical: 15,
                    alignItems: "center",
                    opacity: addingPeople ? 0.7 : 1,
                  }}
                >
                  {addingPeople ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>
                      Add {selectedAddContacts.length} {selectedAddContacts.length === 1 ? "person" : "people"}
              </Text>
                  )}
            </TouchableOpacity>
        </View>
            ) : null}
      </View>
        </>
      ) : showGroupSettings ? (
        <>
          <StatusBar barStyle="light-content" backgroundColor="#000" translucent />
          <ScrollView
            style={{ flex: 1, backgroundColor: "#000" }}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 28) + 24 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ paddingHorizontal: 16, paddingTop: insets.top + 6 }}>
            <TouchableOpacity
                onPress={() => setShowGroupSettings(false)}
                hitSlop={12}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6, marginBottom: 8 }}
              >
                <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>

              <View style={{ alignItems: "center", marginBottom: 28 }}>
                <View
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: 44,
                    backgroundColor: "#2C2C2E",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    marginBottom: 14,
                  }}
                >
                  <Image
                    source={{
                      uri: `https://api.dicebear.com/9.x/shapes/png?seed=${encodeURIComponent(group.name || group._id || "group")}&size=176`,
                    }}
                    style={{ width: 88, height: 88 }}
                  />
            </View>
                  <TouchableOpacity
                  onPress={openEditGroup}
                  activeOpacity={0.85}
                  style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 }}
                >
                  <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 26, textAlign: "center" }} numberOfLines={2}>
                    {group.name}
                  </Text>
                  <Ionicons name="pencil" size={16} color="#fff" />
                  </TouchableOpacity>
              </View>

              <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 18, marginBottom: 10 }}>
                Group Members
                    </Text>
              <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, overflow: "hidden", marginBottom: 26 }}>
                <TouchableOpacity
                  onPress={openAddPeopleContacts}
                  activeOpacity={0.75}
                  style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 14 }}
                >
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="add" size={22} color="#fff" />
                  </View>
                  <Text style={{ color: ACCENT_BLUE, fontSize: 16, fontWeight: "700" }}>Add people to group</Text>
                </TouchableOpacity>

                      <TouchableOpacity
                  onPress={openInvite}
                  activeOpacity={0.75}
                  style={[{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 14 }, settingsRowDivider]}
                      >
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="link" size={18} color="#fff" />
                  </View>
                  <Text style={{ color: ACCENT_BLUE, fontSize: 16, fontWeight: "700" }}>Add people via group link</Text>
                      </TouchableOpacity>

                {settingsMemberRows.map((row) => (
                      <TouchableOpacity
                    key={row.key}
                    activeOpacity={0.75}
                    onPress={() => setMemberActionRow(row)}
                    style={[{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 12 }, settingsRowDivider]}
                  >
                    <PersonAvatar name={row.name} uri={row.photoUri} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }} numberOfLines={1}>
                        {row.name}
                      </Text>
                      {!!row.subtitle && (
                        <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                          {row.subtitle}
                        </Text>
                      )}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#636366" />
                      </TouchableOpacity>
                ))}
                    </View>

              <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 18, marginBottom: 10 }}>
                Group Settings
              </Text>
              <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, overflow: "hidden" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 14 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="git-network-outline" size={20} color="#fff" />
                    </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>Simplify group debts</Text>
                    <Text style={{ color: "#8E8E93", fontSize: 12, marginTop: 4, lineHeight: 17 }}>
                      Reduce multiple repayments within group members, without changing the final amount.
                      </Text>
                  </View>
                  <Switch
                    value={simplifyDebts}
                    onValueChange={handleToggleSimplifyDebts}
                    trackColor={{ false: "#3A3A3C", true: "#34C759" }}
                    thumbColor="#fff"
                    ios_backgroundColor="#3A3A3C"
                  />
                    </View>

                <TouchableOpacity
                  onPress={handleLeaveGroup}
                  disabled={leavingGroup}
                  activeOpacity={0.75}
                  style={[{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 16 }, settingsRowDivider]}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                    {leavingGroup ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Ionicons name="exit-outline" size={20} color="#fff" />
                    )}
                    </View>
                  <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>Leave group</Text>
                </TouchableOpacity>

                {isCreator ? (
                  <TouchableOpacity
                    onPress={handleDeleteThisGroup}
                    disabled={deletingGroup}
                    activeOpacity={0.75}
                    style={[{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14, paddingVertical: 16 }, settingsRowDivider]}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                      {deletingGroup ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Ionicons name="trash-outline" size={20} color="#fff" />
                      )}
                    </View>
                    <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>Delete group</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </ScrollView>
        </>
      ) : showGroupBootLoader ? (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={["#3A3E28", "#2A2C1E", CONTACTS_BG, CONTACTS_BG]}
            locations={[0, 0.18, 0.42, 1]}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View style={{ paddingHorizontal: 20, paddingTop: insets.top + 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <TouchableOpacity
                onPress={onBack}
                hitSlop={12}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6 }}
              >
                <Ionicons name="arrow-back" size={24} color="#fff" />
              </TouchableOpacity>
              <View style={{ width: 36, height: 36 }} />
                      </View>
            <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 32, lineHeight: 38 }} numberOfLines={2}>
              {group.name}
            </Text>
                    </View>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="large" color={ACCENT_BLUE} />
                      </View>
        </>
      ) : isGroupExpenseEmpty ? (
        <>
          <View style={{ flex: 1 }}>
            <LinearGradient
              pointerEvents="none"
              colors={["#3A3E28", "#2A2C1E", CONTACTS_BG, CONTACTS_BG]}
              locations={[0, 0.18, 0.42, 1]}
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            />

            <View style={{ paddingHorizontal: 20, paddingTop: insets.top + 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
                              <TouchableOpacity
                  onPress={onBack}
                  hitSlop={12}
                  style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6 }}
                >
                  <Ionicons name="arrow-back" size={24} color="#fff" />
                              </TouchableOpacity>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                              <TouchableOpacity
                    onPress={handleShareLink}
                    activeOpacity={0.8}
                    style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                  >
                    <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
                    <Text style={{ color: "#fff", fontSize: 15, fontFamily: FONT.headingSemi }}>Share</Text>
                              </TouchableOpacity>
                  <TouchableOpacity
                    onPress={openGroupSettings}
                    hitSlop={10}
                    style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
                  >
                    <Ionicons name="settings-outline" size={22} color="#fff" />
                  </TouchableOpacity>
                            </View>
                          </View>

              <Text
                style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 32, lineHeight: 38, marginBottom: 16, letterSpacing: 0.2 }}
                numberOfLines={2}
              >
                {group.name}
              </Text>

              <View style={{ flexDirection: "row", alignItems: "center" }}>
                {members.slice(0, 5).map((m, index) => {
                  const id = String(m.userId || m._id || m.name || `m-${index}`);
                  const isYou = id && myMemberId && id === myMemberId;
                  const label = isYou ? (m.name || "You") : (m.name || "Member");
                  const avatarUri = resolvePersonPhotoUri({
                    person: m,
                    contacts: deviceContacts,
                    selfId: myMemberId,
                    backendUser,
                  });
                  return (
                    <PersonAvatar
                      key={`empty-av-${id}-${index}`}
                      name={label}
                      uri={avatarUri}
                      size={44}
                      style={{
                        marginLeft: index === 0 ? 0 : -12,
                        zIndex: 5 - index,
                      }}
                    />
                  );
                })}
                {members.length > 5 ? (
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: "#2C2C2E",
                      alignItems: "center",
                      justifyContent: "center",
                      marginLeft: -12,
                      borderWidth: 2.5,
                      borderColor: "transparent",
                    }}
                  >
                    <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>+{members.length - 5}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingBottom: 20 }}>
              <Image
                source={EMPTY_GROUP_EXPENSE_IMG}
                style={{ width: 260, height: 200, marginBottom: 8 }}
                resizeMode="contain"
              />
              <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 26, textAlign: "center", marginTop: 8 }}>
                Add Your First Expense
              </Text>
              <Text style={{ color: "#C7C7CC", fontSize: 14, textAlign: "center", marginTop: 8, lineHeight: 20 }}>
                and split it with your group members
              </Text>
              <AnimatedDownChevrons />
                  </View>
                </View>

          <View
            style={{
              paddingHorizontal: 20,
              paddingTop: 10,
              paddingBottom: Math.max(insets.bottom, 16),
              backgroundColor: CONTACTS_BG,
            }}
          >
            <ShinyAddExpenseButton onPress={openAddExpenseFlow} />
          </View>
        </>
      ) : (
        <>
          <View style={{ flex: 1 }}>
            <LinearGradient
              pointerEvents="none"
              colors={["#3A3E28", "#2A2C1E", CONTACTS_BG, CONTACTS_BG]}
              locations={[0, 0.14, 0.36, 1]}
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            />

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: 110 + Math.max(insets.bottom, 12) }}
              showsVerticalScrollIndicator={false}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[ACCENT_BLUE]} tintColor={ACCENT_BLUE} />}
            >
              <View style={{ paddingHorizontal: 20, paddingTop: insets.top + 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
            <TouchableOpacity
                    onPress={onBack}
                    hitSlop={12}
                    style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6 }}
            >
                    <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                    <TouchableOpacity onPress={handleShareLink} activeOpacity={0.8} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
                      <Text style={{ color: "#fff", fontSize: 15, fontFamily: FONT.headingSemi }}>Share</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={openGroupSettings}
                      hitSlop={10}
                      style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
                    >
                      <Ionicons name="settings-outline" size={22} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 30, lineHeight: 36, marginBottom: 16 }} numberOfLines={2}>
                  {group.name}
                </Text>

                {groupHomeSummary.allSettled ? (
                  <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, paddingVertical: 22, paddingHorizontal: 18, marginBottom: 22, alignItems: "center" }}>
                    <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, textAlign: "center" }}>
                      All settled up! 🥳
                    </Text>
                    <Text style={{ color: "#8E8E93", fontSize: 14, marginTop: 8 }}>
                      with {groupHomeSummary.memberCount} {groupHomeSummary.memberCount === 1 ? "member" : "members"}
                    </Text>
              </View>
            ) : (
                  <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, padding: 16, marginBottom: 22, flexDirection: "row" }}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#22C55E", alignItems: "center", justifyContent: "center" }}>
                          <Ionicons name="arrow-down" size={14} color="#fff" />
                      </View>
                        <Text style={{ color: "#A1A1AA", fontSize: 13 }}>You will get</Text>
                    </View>
                      <Text style={{ color: "#22C55E", fontFamily: FONT.heading, fontSize: 28 }}>
                        {formatCurrency(groupHomeSummary.willGet, group.currency)}
                      </Text>
                    </View>
                    <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: "#3A3A3C", marginVertical: 2 }} />
                    <View style={{ flex: 1, paddingLeft: 14 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center" }}>
                          <Ionicons name="arrow-up" size={14} color="#fff" />
                  </View>
                        <Text style={{ color: "#A1A1AA", fontSize: 13 }}>You need to pay</Text>
                          </View>
                      <Text style={{ color: "#EF4444", fontFamily: FONT.heading, fontSize: 28 }}>
                        {formatCurrency(groupHomeSummary.needPay, group.currency)}
                            </Text>
                            </View>
                          </View>
                )}

                {simplifyDebts && suggestedRepayments.length > 0 ? (
                  <>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                      <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 22 }}>
                        Simplified repayments
                      </Text>
                      <Text style={{ color: "#8E8E93", fontSize: 12, fontWeight: "600" }}>
                        {suggestedRepayments.length} total
                      </Text>
                          </View>
                    <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, paddingHorizontal: 14, marginBottom: 22, overflow: "hidden" }}>
                      {suggestedRepayments.map((row, index) => (
                        <View
                          key={row.key}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                            paddingVertical: 14,
                            borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                            borderTopColor: "#2C2C2E",
                          }}
                        >
                          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                            <Ionicons name="swap-horizontal" size={16} color={ACCENT_BLUE} />
                        </View>
                          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600", flex: 1 }} numberOfLines={2}>
                            {row.text}
                          </Text>
                          <Text style={{ color: "#22C55E", fontSize: 14, fontWeight: "800" }}>{row.amount}</Text>
                      </View>
                      ))}
                    </View>
                  </>
                ) : null}

                <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 22, marginBottom: 12 }}>Group Members</Text>
                <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, paddingHorizontal: 14, marginBottom: 22, overflow: "hidden" }}>
                  {memberDebtRows.length === 0 ? (
                    <Text style={{ color: "#8E8E93", paddingVertical: 18, textAlign: "center" }}>No other members yet</Text>
                  ) : (
                    memberDebtRows.map((row, index) => (
                      <View
                        key={row.key}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          paddingVertical: 14,
                          borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                          borderTopColor: "#2C2C2E",
                        }}
                      >
                        <PersonAvatar
                          name={row.name}
                          uri={resolvePersonPhotoUri({
                            person: { name: row.name, userId: row.userId, ...(members.find((m) => String(m.userId || m._id || "") === row.userId) || {}) },
                            contacts: deviceContacts,
                            selfId: myMemberId,
                            backendUser,
                          })}
                          size={44}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }} numberOfLines={1}>{row.name}</Text>
                          {row.settled ? (
                            <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 3, fontWeight: "600" }}>All settled up!</Text>
                          ) : (
                            <>
                              <Text style={{ color: row.owesYou ? "#22C55E" : "#EF4444", fontSize: 13, marginTop: 3, fontWeight: "600" }}>
                                {row.owesYou
                                  ? `Will pay you ${formatCurrency(row.amount, group.currency)}`
                                  : `You will pay ${formatCurrency(row.amount, group.currency)}`}
                              </Text>
                              {row.owesYou ? (
                                <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
                                  <TouchableOpacity onPress={() => openMarkReceived(row)}>
                                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Mark as Received</Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    onPress={() => {
                                      const amountLabel = formatCurrency(row.amount, group.currency);
                                      const member =
                                        members.find(
                                          (m) => String(m.userId || m._id || "") === String(row.userId)
                                        ) || {};
                                      const matched = findDeviceContact(
                                        {
                                          ...member,
                                          name: row.name,
                                          phone: member.phone || member.phoneNumber,
                                          email: member.email,
                                        },
                                        deviceContacts
                                      );
                                      const phone =
                                        member.phone ||
                                        member.phoneNumber ||
                                        matched?.phone ||
                                        "";
                                      const creditorName =
                                        backendUser?.fullName ||
                                        backendUser?.name ||
                                        currentUsername ||
                                        "a PlayFlash member";
                                      Alert.alert(
                                        "WhatsApp Reminder",
                                        `Open WhatsApp with a PlayFlash payment due note for ${row.name} (${amountLabel})?`,
                                        [
                                          { text: "Cancel", style: "cancel" },
                                          {
                                            text: "Open WhatsApp",
                                            onPress: () => {
                                              openWhatsAppPaymentReminder({
                                                phone,
                                                debtorName: row.name,
                                                amountLabel,
                                                groupName: group.name,
                                                shareId: group.shareId,
                                                creditorName,
                                              }).catch(() => {});
                                            },
                                          },
                                        ]
                                      );
                                    }}
                                  >
                                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Send Reminder</Text>
                                  </TouchableOpacity>
                  </View>
                              ) : (
                                <TouchableOpacity
                                  style={{ marginTop: 8 }}
                                  onPress={() => {
                                    setSettleForm({
                                      fromUserId: myMemberId,
                                      toUserId: row.userId,
                                      amount: String(row.amount),
                                    });
                                    setShowSettle(true);
                                  }}
                                >
                                  <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Settle Up</Text>
                                </TouchableOpacity>
                )}
              </>
            )}
                        </View>
                      </View>
                    ))
                  )}
              </View>

                <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 22, marginBottom: 12 }}>History</Text>
                <View style={{ backgroundColor: "#1C1C1E", borderRadius: 16, paddingHorizontal: 14, paddingBottom: 8, overflow: "hidden" }}>
                  {historySections.map((section) => (
                    <View key={section.title}>
                      <Text style={{ color: "#8E8E93", fontSize: 13, fontWeight: "600", paddingTop: 14, paddingBottom: 8 }}>
                        {section.title}
                      </Text>
                      {section.items.map((item) => (
                        <View
                          key={item.id}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                            paddingVertical: 12,
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: "#2C2C2E",
                          }}
                        >
                          {item.emoji ? (
                            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                              <Text style={{ fontSize: 20 }}>{item.emoji}</Text>
              </View>
                          ) : (
                            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                              <Ionicons name={item.icon || "people-outline"} size={18} color="#8E8E93" />
                  </View>
                )}
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700" }} numberOfLines={2}>
                              {item.title}
                            </Text>
                            <Text style={{ color: "#8E8E93", fontSize: 12, marginTop: 3 }}>{item.dateLabel}</Text>
              </View>
                          {(item.sideLabel || item.sideAmount) ? (
                            <View style={{ alignItems: "flex-end", maxWidth: 120 }}>
                              {!!item.sideLabel && (
                                <Text style={{ color: item.kind === "settlement" ? "#fff" : item.sideColor, fontSize: 11, fontWeight: "600", textAlign: "right" }}>
                                  {item.sideLabel}
                                </Text>
                              )}
                              {!!item.sideAmount && (
                                <Text style={{ color: item.sideColor, fontSize: 13, fontWeight: "800", marginTop: 2, textAlign: "right" }}>
                                  {item.sideAmount}
                                </Text>
              )}
            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </View>
      </ScrollView>

            <View
              style={{
                position: "absolute",
                left: 20,
                right: 20,
                bottom: Math.max(insets.bottom, 14),
              }}
            >
              <ShinyAddExpenseButton onPress={openAddExpenseFlow} />
            </View>
          </View>
        </>
      )}

      {/* Add Expense Modal */}
      <ExpenseModalFrame
        visible={showAddExpense}
        onRequestClose={() => { setShowAddExpense(false); resetExpenseForm(); }}
        onDismiss={() => { setShowAddExpense(false); resetExpenseForm(); }}
        keyboardPad={expenseModalKeyboardHeight}
        bottomInset={insets.bottom}
        sheetMaxHeight={expenseSheetMaxHeight}
        scrollMaxHeight={expenseScrollMaxHeight}
        keyboardOpen={expenseModalKeyboardHeight > 0}
        scrollRef={addExpenseScrollRef}
        header={(
          <View style={{ paddingHorizontal: 24, paddingTop: 12, flexShrink: 0 }}>
            <View style={modalHandle} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <Text style={[modalTitle, { marginBottom: 0 }]}>Add Expense</Text>
              <TouchableOpacity
                onPress={handleScanReceipt}
                disabled={scanning}
                style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#F0FDF4", borderWidth: 1, borderColor: "#9AEA62", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 }}
              >
                {scanning ? (
                  <ActivityIndicator size={14} color="#9AEA62" />
                ) : (
                  <Ionicons name="scan-outline" size={15} color="#166534" />
                )}
                <Text style={{ fontSize: 12, fontWeight: "700", color: "#166534" }}>
                  {scanning ? "Scanning…" : "Scan Receipt"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        footer={(
          <View style={modalButtons}>
            <TouchableOpacity onPress={() => { setShowAddExpense(false); resetExpenseForm(); }} style={modalCancelBtn}>
              <Text style={modalCancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleAddExpense} disabled={addingExpense} style={[modalConfirmBtn, { opacity: addingExpense ? 0.6 : 1 }]}>
              {addingExpense ? <ActivityIndicator color="#9AEA62" size="small" /> : <Text style={modalConfirmText}>Add expense</Text>}
            </TouchableOpacity>
          </View>
        )}
      >
            {(() => {
              const selectedUserIds = expForm.splitAmongUserIds.length > 0 ? expForm.splitAmongUserIds : members.map(memberId);
              const pctTotal = selectedUserIds.reduce((sum, id) => sum + parseFloat(expForm.percentageSplits[id] || "0"), 0);
              const exactTotal = selectedUserIds.reduce((sum, id) => sum + parseFloat(expForm.exactSplits[id] || "0"), 0);
              return (
                <View style={{ backgroundColor: "#F0FDF4", borderRadius: 10, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: "#BBF7D0" }}>
                  <Text style={{ color: "#166534", fontWeight: "700", fontSize: 12 }}>
                    Split preview: {selectedUserIds.length} member(s)
                    {expForm.splitMethod === "percentage" ? ` • ${pctTotal.toFixed(1)}%` : ""}
                    {expForm.splitMethod === "exact" ? ` • ${group.currency} ${exactTotal.toFixed(2)}` : ""}
                  </Text>
                </View>
              );
            })()}

            <Text style={modalLabel}>DESCRIPTION *</Text>
            <TextInput
              value={expForm.description}
              onChangeText={(v) => setExpForm({ ...expForm, description: v })}
              style={modalInput}
              placeholder="What for?"
              placeholderTextColor="#9CA3AF"
            />

            <Text style={modalLabel}>AMOUNT *</Text>
            <TextInput
              value={expForm.amount}
              onChangeText={(v) => setExpForm({ ...expForm, amount: v })}
              style={modalInput}
              placeholder={`Amount (${group.currency})`}
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
            />

            <Text style={modalLabel}>CATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: "row", gap: 8, paddingRight: 8 }}>
                {[...CATEGORIES, { value: "other", label: "Other" }].map((c) => (
                  <TouchableOpacity
                    key={c.value}
                    onPress={() => setExpCategory(c.value)}
                    style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: expCategory === c.value ? "#081126" : "#F3F4F6" }}
                  >
                    <Text style={{ color: expCategory === c.value ? "#9AEA62" : "#374151", fontWeight: "600", fontSize: 13 }}>{c.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={modalLabel}>PAID BY *</Text>
            {!expForm.paidByUserId && (
              <Text style={{ color: "#B45309", fontSize: 12, marginBottom: 8, marginTop: -4 }}>
                Tap who paid for this expense
              </Text>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {members.map((m) => (
                  <TouchableOpacity key={memberId(m)} onPress={() => setExpForm({ ...expForm, paidByUserId: memberId(m) })}
                    style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: expForm.paidByUserId === memberId(m) ? "#081126" : "#F3F4F6", borderWidth: expForm.paidByUserId === memberId(m) ? 0 : 1, borderColor: "#E5E7EB" }}>
                    <Text style={{ color: expForm.paidByUserId === memberId(m) ? "#9AEA62" : "#374151", fontWeight: "600" }}>{idToName[memberId(m)] || m.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={modalLabel}>SPLIT AMONG</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {members.map((m) => {
                  const sel = expForm.splitAmongUserIds.includes(memberId(m));
                  return (
                    <TouchableOpacity key={memberId(m)} onPress={() => setExpForm((prev) => ({
                      ...prev,
                      splitAmongUserIds: sel ? prev.splitAmongUserIds.filter((id) => id !== memberId(m)) : [...prev.splitAmongUserIds, memberId(m)]
                    }))} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: sel ? "#9AEA62" : "#F3F4F6" }}>
                      <Text style={{ color: sel ? "#081126" : "#374151", fontWeight: "600" }}>{idToName[memberId(m)] || m.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              <TouchableOpacity onPress={() => setExpForm((prev) => ({ ...prev, splitAmongUserIds: members.map(memberId) }))} style={{ backgroundColor: "#E5E7EB", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 }}>
                <Text style={{ color: "#374151", fontSize: 12, fontWeight: "600" }}>Select all</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setExpForm((prev) => ({ ...prev, splitAmongUserIds: [] }))} style={{ backgroundColor: "#E5E7EB", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 }}>
                <Text style={{ color: "#374151", fontSize: 12, fontWeight: "600" }}>Auto (all)</Text>
              </TouchableOpacity>
            </View>

            <Text style={modalLabel}>SPLIT TYPE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[{ key: "equal", label: "Equal" }, { key: "exact", label: "Exact" }, { key: "percentage", label: "%" }, { key: "shares", label: "Shares" }].map((m) => (
                  <TouchableOpacity key={m.key} onPress={() => setExpForm((prev) => ({ ...prev, splitMethod: m.key }))}
                    style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10, alignItems: "center", backgroundColor: expForm.splitMethod === m.key ? "#081126" : "#F3F4F6" }}>
                    <Text style={{ color: expForm.splitMethod === m.key ? "#9AEA62" : "#374151", fontWeight: "700" }}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {expForm.splitMethod === "percentage" && (
              <TouchableOpacity onPress={() => {
                const selected = expForm.splitAmongUserIds.length > 0 ? expForm.splitAmongUserIds : members.map(memberId);
                if (!selected.length) return;
                const base = Math.floor((100 / selected.length) * 100) / 100;
                const rem = Math.round((100 - base * selected.length) * 100) / 100;
                const map = {};
                selected.forEach((id, i) => { map[id] = String(i === 0 ? base + rem : base); });
                setExpForm((prev) => ({ ...prev, percentageSplits: { ...prev.percentageSplits, ...map } }));
              }} style={{ backgroundColor: "#F0FDF4", borderRadius: 10, paddingVertical: 9, alignItems: "center", marginBottom: 10, borderWidth: 1, borderColor: "#BBF7D0" }}>
                <Text style={{ color: "#166534", fontWeight: "700", fontSize: 12 }}>Auto distribute equally</Text>
              </TouchableOpacity>
            )}

            {expForm.splitMethod !== "equal" && (() => {
              const splitUids = expForm.splitAmongUserIds.length > 0 ? expForm.splitAmongUserIds : members.map(memberId);
              const listMaxH = splitListMaxHeight(splitUids.length);
              return (
              <View style={{ backgroundColor: "#F9FAFB", borderRadius: 12, padding: 10, marginBottom: 14, maxHeight: listMaxH, borderWidth: 1, borderColor: "#E5E7EB" }}>
                {splitUids.length > 4 && (
                  <Text style={{ color: "#6B7280", fontSize: 11, marginBottom: 6 }}>Scroll to see all members</Text>
                )}
                <ScrollView showsVerticalScrollIndicator={splitUids.length > 4} nestedScrollEnabled>
                  {splitUids.map((uid) => {
                    const member = members.find((m) => memberId(m) === uid);
                    if (!member) return null;
                    const isShares = expForm.splitMethod === "shares";
                    const stateKey = expForm.splitMethod === "exact" ? "exactSplits" : expForm.splitMethod === "percentage" ? "percentageSplits" : "sharesSplits";
                    const value = isShares
                      ? getSharesSplitDisplayValue(expForm.sharesSplits, uid)
                      : expForm.splitMethod === "exact"
                        ? expForm.exactSplits[uid] || ""
                        : expForm.percentageSplits[uid] || "";
                    return (
                      <View key={uid} style={{ flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 8 }}>
                        <Text style={{ flex: 1, color: "#111827", fontWeight: "600" }}>{idToName[uid] || member.name}</Text>
                        <View style={{ width: 110, flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", paddingHorizontal: 8 }}>
                          <Text style={{ color: "#9CA3AF", marginRight: 4 }}>{expForm.splitMethod === "exact" ? group.currency : expForm.splitMethod === "percentage" ? "%" : "×"}</Text>
                          <TextInput
                            value={String(value)}
                            onChangeText={(v) => {
                              const next = isShares ? sanitizeSharesInput(v) : v;
                              setExpForm((prev) => ({ ...prev, [stateKey]: { ...prev[stateKey], [uid]: next } }));
                            }}
                            placeholder={isShares ? "1" : expForm.splitMethod === "exact" ? "0.00" : "0"}
                            placeholderTextColor="#9CA3AF"
                            keyboardType={isShares ? "number-pad" : "decimal-pad"}
                            selectTextOnFocus={isShares}
                            style={{ flex: 1, paddingVertical: 8, color: "#111827" }}
                          />
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
              );
            })()}

            {/* Date */}
            <Text style={modalLabel}>EXPENSE DATE</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <TouchableOpacity
                onPress={() => setUseCustomDate((v) => !v)}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: useCustomDate ? "#081126" : "#F3F4F6", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 }}
              >
                <Ionicons name={useCustomDate ? "calendar" : "calendar-outline"} size={15} color={useCustomDate ? "#9AEA62" : "#374151"} />
                <Text style={{ color: useCustomDate ? "#9AEA62" : "#374151", fontWeight: "600", fontSize: 13 }}>
                  {useCustomDate ? expDate.toLocaleDateString() : "Today"}
                </Text>
              </TouchableOpacity>
              {useCustomDate && (
                <TouchableOpacity onPress={() => setShowExpDatePicker(true)}
                  style={{ backgroundColor: "#F3F4F6", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text style={{ color: "#374151", fontWeight: "600", fontSize: 13 }}>Change</Text>
                </TouchableOpacity>
              )}
            </View>
            {showExpDatePicker && (
              <DateTimePicker
                value={expDate}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                maximumDate={new Date()}
                onChange={(e, d) => {
                  setShowExpDatePicker(Platform.OS === "ios");
                  if (e.type !== "dismissed" && d) { setExpDate(d); setUseCustomDate(true); }
                }}
              />
            )}

            {/* Notes */}
            <View
              onLayout={(e) => {
                addNotesFieldY.current = e.nativeEvent.layout.y;
              }}
            >
              <Text style={modalLabel}>NOTES (optional)</Text>
              <TextInput
                value={expForm.notes}
                onChangeText={(v) => setExpForm((prev) => ({ ...prev, notes: v }))}
                onFocus={() => scrollToFieldY(addExpenseScrollRef, addNotesFieldY.current)}
                style={[modalInput, { height: 70, textAlignVertical: "top", marginBottom: 0 }]}
                placeholder="Any extra details..."
                placeholderTextColor="#9CA3AF"
                multiline
              />
            </View>
      </ExpenseModalFrame>

      {/* Add Member Modal */}
      <Modal visible={showAddMember} transparent animationType="slide" hardwareAccelerated onRequestClose={() => { setShowAddMember(false); setMemberName(""); setAddMemberTargetExpenseId(null); }}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}>
          <TouchableOpacity style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} activeOpacity={1} onPress={() => { setShowAddMember(false); setMemberName(""); setAddMemberTargetExpenseId(null); }} />
          <KeyboardAvoidingView style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} behavior={Platform.OS === "ios" ? "padding" : "padding"}>
          <View style={modalSheet}>
            <View style={modalHandle} />
            <Text style={modalTitle}>Add Member</Text>
            {addMemberTargetExpenseId && (
              <View style={{ backgroundColor: "#FFF7ED", borderRadius: 10, padding: 10, marginBottom: 14, borderWidth: 1, borderColor: "#FED7AA" }}>
                <Text style={{ color: "#C2410C", fontSize: 12, fontWeight: "600" }}>This member will be added to the selected expense and the split will be recalculated equally.</Text>
              </View>
            )}
            <Text style={modalLabel}>NAME *</Text>
            <TextInput value={memberName} onChangeText={setMemberName}
              style={modalInput} placeholder="Enter member name" placeholderTextColor="#9CA3AF" autoFocus />
            <Text style={modalLabel}>EMAIL (optional — sends them a notification)</Text>
            <TextInput value={memberEmail} onChangeText={setMemberEmail}
              style={modalInput} placeholder="member@email.com" placeholderTextColor="#9CA3AF"
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
            <View style={modalButtons}>
              <TouchableOpacity onPress={() => { setShowAddMember(false); setMemberName(""); setAddMemberTargetExpenseId(null); }} style={modalCancelBtn}>
                <Text style={modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleAddMember} disabled={addingMember} style={[modalConfirmBtn, { opacity: addingMember ? 0.6 : 1 }]}>
                {addingMember ? <ActivityIndicator color="#081126" size="small" /> : <Text style={modalConfirmText}>Add</Text>}
              </TouchableOpacity>
            </View>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Edit Expense Modal */}
      <ExpenseModalFrame
        visible={showEditExpense}
        onRequestClose={() => { setShowEditExpense(false); setEditingExpense(null); }}
        onDismiss={() => { setShowEditExpense(false); setEditingExpense(null); }}
        keyboardPad={expenseModalKeyboardHeight}
        bottomInset={insets.bottom}
        sheetMaxHeight={expenseSheetMaxHeight}
        scrollMaxHeight={expenseScrollMaxHeight}
        keyboardOpen={expenseModalKeyboardHeight > 0}
        scrollRef={editExpenseScrollRef}
        header={(
          <View style={{ paddingHorizontal: 24, paddingTop: 12, flexShrink: 0 }}>
            <View style={modalHandle} />
            <Text style={[modalTitle, { marginBottom: 12 }]}>Edit Expense</Text>
          </View>
        )}
        footer={(
          <View style={modalButtons}>
            <TouchableOpacity onPress={() => { setShowEditExpense(false); setEditingExpense(null); }} style={modalCancelBtn}>
              <Text style={modalCancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleEditExpense} disabled={editingExp} style={[modalConfirmBtn, { opacity: editingExp ? 0.6 : 1 }]}>
              {editingExp ? <ActivityIndicator color="#081126" size="small" /> : <Text style={modalConfirmText}>Save</Text>}
            </TouchableOpacity>
          </View>
        )}
      >
            <Text style={modalLabel}>DESCRIPTION *</Text>
            <TextInput
              value={editExpForm.description}
              onChangeText={(v) => setEditExpForm((p) => ({ ...p, description: v }))}
              style={modalInput}
              placeholder="What for?"
              placeholderTextColor="#9CA3AF"
            />

            <Text style={modalLabel}>AMOUNT *</Text>
            <TextInput
              value={editExpForm.amount}
              onChangeText={(v) => setEditExpForm((p) => ({ ...p, amount: v }))}
              style={modalInput}
              placeholder={`Amount (${group.currency})`}
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
            />

            <Text style={modalLabel}>CATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: "row", gap: 8, paddingRight: 8 }}>
                {[...CATEGORIES, { value: "other", label: "Other" }].map((c) => (
                  <TouchableOpacity
                    key={c.value}
                    onPress={() => setEditExpCategory(c.value)}
                    style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: editExpCategory === c.value ? "#081126" : "#F3F4F6" }}
                  >
                    <Text style={{ color: editExpCategory === c.value ? "#9AEA62" : "#374151", fontWeight: "600", fontSize: 13 }}>{c.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={modalLabel}>PAID BY *</Text>
            {!editExpForm.paidByUserId && (
              <Text style={{ color: "#B45309", fontSize: 12, marginBottom: 8, marginTop: -4 }}>
                Tap who paid for this expense
              </Text>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {members.map((m) => (
                  <TouchableOpacity key={memberId(m)} onPress={() => setEditExpForm((p) => ({ ...p, paidByUserId: memberId(m) }))}
                    style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: editExpForm.paidByUserId === memberId(m) ? "#081126" : "#F3F4F6", borderWidth: editExpForm.paidByUserId === memberId(m) ? 0 : 1, borderColor: "#E5E7EB" }}>
                    <Text style={{ color: editExpForm.paidByUserId === memberId(m) ? "#9AEA62" : "#374151", fontWeight: "600" }}>{idToName[memberId(m)] || m.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={modalLabel}>SPLIT AMONG</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {members.map((m) => {
                  const sel = editExpForm.splitAmongUserIds.includes(memberId(m));
                  return (
                    <TouchableOpacity key={memberId(m)} onPress={() => setEditExpForm((prev) => ({
                      ...prev,
                      splitAmongUserIds: sel ? prev.splitAmongUserIds.filter((id) => id !== memberId(m)) : [...prev.splitAmongUserIds, memberId(m)]
                    }))} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: sel ? "#9AEA62" : "#F3F4F6" }}>
                      <Text style={{ color: sel ? "#081126" : "#374151", fontWeight: "600" }}>{idToName[memberId(m)] || m.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <Text style={modalLabel}>SPLIT TYPE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[{ key: "equal", label: "Equal" }, { key: "exact", label: "Exact" }, { key: "percentage", label: "%" }, { key: "shares", label: "Shares" }].map((m) => (
                  <TouchableOpacity key={m.key} onPress={() => setEditExpForm((p) => ({ ...p, splitMethod: m.key }))}
                    style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10, alignItems: "center", backgroundColor: editExpForm.splitMethod === m.key ? "#081126" : "#F3F4F6" }}>
                    <Text style={{ color: editExpForm.splitMethod === m.key ? "#9AEA62" : "#374151", fontWeight: "700" }}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {editExpForm.splitMethod !== "equal" && (() => {
              const splitUids = editExpForm.splitAmongUserIds.length > 0 ? editExpForm.splitAmongUserIds : members.map(memberId);
              const listMaxH = splitListMaxHeight(splitUids.length);
              return (
              <View style={{ backgroundColor: "#F9FAFB", borderRadius: 12, padding: 10, marginBottom: 14, maxHeight: listMaxH, borderWidth: 1, borderColor: "#E5E7EB" }}>
                {splitUids.length > 4 && (
                  <Text style={{ color: "#6B7280", fontSize: 11, marginBottom: 6 }}>Scroll to see all members</Text>
                )}
                <ScrollView showsVerticalScrollIndicator={splitUids.length > 4} nestedScrollEnabled>
                  {splitUids.map((uid) => {
                    const member = members.find((m) => memberId(m) === uid);
                    if (!member) return null;
                    const isShares = editExpForm.splitMethod === "shares";
                    const stateKey = editExpForm.splitMethod === "exact" ? "exactSplits" : editExpForm.splitMethod === "percentage" ? "percentageSplits" : "sharesSplits";
                    const value = isShares
                      ? getSharesSplitDisplayValue(editExpForm.sharesSplits, uid)
                      : editExpForm[stateKey][uid] || "";
                    return (
                      <View key={uid} style={{ flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 8 }}>
                        <Text style={{ flex: 1, color: "#111827", fontWeight: "600" }}>{idToName[uid] || member.name}</Text>
                        <View style={{ width: 110, flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", paddingHorizontal: 8 }}>
                          <Text style={{ color: "#9CA3AF", marginRight: 4 }}>{editExpForm.splitMethod === "exact" ? group.currency : editExpForm.splitMethod === "percentage" ? "%" : "×"}</Text>
                          <TextInput
                            value={String(value)}
                            onChangeText={(v) => {
                              const next = isShares ? sanitizeSharesInput(v) : v;
                              setEditExpForm((prev) => ({ ...prev, [stateKey]: { ...prev[stateKey], [uid]: next } }));
                            }}
                            placeholder={isShares ? "1" : "0"}
                            placeholderTextColor="#9CA3AF"
                            keyboardType={isShares ? "number-pad" : "decimal-pad"}
                            selectTextOnFocus={isShares}
                            style={{ flex: 1, paddingVertical: 8, color: "#111827" }}
                          />
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
              );
            })()}

            {/* Date */}
            <Text style={modalLabel}>EXPENSE DATE</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <TouchableOpacity onPress={() => setShowEditExpDatePicker(true)}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F3F4F6", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 }}>
                <Ionicons name="calendar-outline" size={15} color="#374151" />
                <Text style={{ color: "#374151", fontWeight: "600", fontSize: 13 }}>{editExpDate.toLocaleDateString()}</Text>
              </TouchableOpacity>
            </View>
            {showEditExpDatePicker && (
              <DateTimePicker
                value={editExpDate}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                maximumDate={new Date()}
                onChange={(e, d) => {
                  setShowEditExpDatePicker(Platform.OS === "ios");
                  if (e.type !== "dismissed" && d) setEditExpDate(d);
                }}
              />
            )}

            {/* Notes */}
            <View
              onLayout={(e) => {
                editNotesFieldY.current = e.nativeEvent.layout.y;
              }}
            >
              <Text style={modalLabel}>NOTES (optional)</Text>
              <TextInput
                value={editExpForm.notes}
                onChangeText={(v) => setEditExpForm((p) => ({ ...p, notes: v }))}
                onFocus={() => scrollToFieldY(editExpenseScrollRef, editNotesFieldY.current)}
                style={[modalInput, { height: 70, textAlignVertical: "top", marginBottom: 0 }]}
                placeholder="Any extra details..."
                placeholderTextColor="#9CA3AF"
                multiline
              />
            </View>
      </ExpenseModalFrame>

      <SplitSuccessOverlay
        visible={!!settleSuccess}
        mode="settled"
        title={settleSuccess?.title}
        subtitle={settleSuccess?.subtitle}
        onDone={() => setSettleSuccess(null)}
      />

      {/* Mark as Received confirmation */}
      <Modal
        visible={showMarkReceived}
        transparent
        animationType="slide"
        hardwareAccelerated
        onRequestClose={() => setShowMarkReceived(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setShowMarkReceived(false)} />
          <View
            style={{
              backgroundColor: "#1C1C1E",
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              paddingHorizontal: 20,
              paddingTop: 18,
              paddingBottom: Math.max(insets.bottom, 16),
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 16 }}>
              <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 22 }}>Mark as Received</Text>
              <TouchableOpacity
                onPress={() => setShowMarkReceived(false)}
                hitSlop={10}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: "#2C2C2E",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="close" size={16} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            <Text style={{ color: "#fff", fontSize: 15, lineHeight: 22, marginBottom: 10 }}>
              Confirm that you have received{" "}
              <Text style={{ fontWeight: "800" }}>{formatCurrency(markReceived.amount, group.currency)}</Text>
              {" "}from{" "}
              <Text style={{ fontWeight: "800" }}>{markReceived.name}</Text>.
            </Text>
            <Text style={{ color: "#8E8E93", fontSize: 13, lineHeight: 18, marginBottom: 22 }}>
              No money will be transferred. This only updates your split status.
            </Text>

            <TouchableOpacity
              onPress={confirmMarkReceived}
              disabled={settling}
              activeOpacity={0.85}
              style={{
                backgroundColor: ACCENT_BLUE,
                borderRadius: 28,
                paddingVertical: 15,
                alignItems: "center",
                marginBottom: 12,
                opacity: settling ? 0.7 : 1,
              }}
            >
              {settling ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Confirm Received</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowMarkReceived(false)}
              activeOpacity={0.85}
              style={{
                borderRadius: 28,
                paddingVertical: 14,
                alignItems: "center",
                borderWidth: 1.5,
                borderColor: ACCENT_BLUE,
                backgroundColor: "#121214",
              }}
            >
              <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Settlement Modal */}
      <Modal visible={showSettle} transparent animationType="slide" hardwareAccelerated onRequestClose={() => setShowSettle(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}>
          <TouchableOpacity style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} activeOpacity={1} onPress={() => setShowSettle(false)} />
          <KeyboardAvoidingView style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} behavior={Platform.OS === "ios" ? "padding" : "padding"}>
          <View style={modalSheet}>
            <View style={modalHandle} />
            <Text style={modalTitle}>Record Settlement</Text>

            <Text style={modalLabel}>FROM (who pays)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {members.map((m) => (
                  <TouchableOpacity key={memberId(m)} onPress={() => setSettleForm({ ...settleForm, fromUserId: memberId(m) })}
                    style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: settleForm.fromUserId === memberId(m) ? "#EF4444" : "#F3F4F6" }}>
                    <Text style={{ color: settleForm.fromUserId === memberId(m) ? "white" : "#374151", fontWeight: "600" }}>{idToName[memberId(m)] || m.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={modalLabel}>TO (who receives)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {members.map((m) => (
                  <TouchableOpacity key={memberId(m)} onPress={() => setSettleForm({ ...settleForm, toUserId: memberId(m) })}
                    style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: settleForm.toUserId === memberId(m) ? "#10B981" : "#F3F4F6" }}>
                    <Text style={{ color: settleForm.toUserId === memberId(m) ? "white" : "#374151", fontWeight: "600" }}>{idToName[memberId(m)] || m.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={modalLabel}>AMOUNT</Text>
            <TextInput value={settleForm.amount} onChangeText={(v) => setSettleForm({ ...settleForm, amount: v })}
              style={modalInput} placeholder={`Amount (${group.currency})`} placeholderTextColor="#9CA3AF" keyboardType="decimal-pad" />

            <View style={modalButtons}>
              <TouchableOpacity onPress={() => setShowSettle(false)} style={modalCancelBtn}>
                <Text style={modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSettle} disabled={settling} style={[modalConfirmBtn, { opacity: settling ? 0.6 : 1 }]}>
                {settling ? <ActivityIndicator color="#081126" size="small" /> : <Text style={modalConfirmText}>Record</Text>}
              </TouchableOpacity>
            </View>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Member action sheet (settings) */}
      <Modal
        visible={!!memberActionRow}
        transparent
        animationType="fade"
        hardwareAccelerated
        onRequestClose={() => setMemberActionRow(null)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setMemberActionRow(null)}>
            <BlurView
              intensity={Platform.OS === "ios" ? 55 : 80}
              tint="dark"
              experimentalBlurMethod="dimezisBlurView"
              style={StyleSheet.absoluteFillObject}
            />
            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "rgba(0,0,0,0.72)" }]} />
          </Pressable>
          <View style={{ paddingHorizontal: 12, paddingBottom: Math.max(insets.bottom, 12) }}>
            <View
              style={{
                backgroundColor: "#1C1C1E",
                borderRadius: 16,
                overflow: "hidden",
                marginBottom: 10,
              }}
            >
              <TouchableOpacity
                onPress={() => {
                  if (!memberActionRow?.member) return;
                  const targetId = String(memberActionRow.member.userId || memberActionRow.member._id || "");
                  const creatorId = String(group.createdBy || "");
                  if (creatorId && targetId && targetId === creatorId) {
                    setMemberActionRow(null);
                    showHotToast("Group creator cannot leave or be removed");
                    return;
                  }
                  handleRemoveMember(memberActionRow.member, { confirm: false });
                }}
                disabled={removingMember}
                activeOpacity={0.8}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 14,
                  paddingHorizontal: 18,
                  paddingVertical: 18,
                  opacity: removingMember ? 0.7 : 1,
                }}
              >
                {removingMember ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Ionicons name="trash-outline" size={22} color="#fff" />
                )}
                <Text style={{ color: "#fff", fontSize: 17, fontWeight: "600" }}>Remove from group</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => setMemberActionRow(null)}
              activeOpacity={0.85}
              style={{
                backgroundColor: "#1C1C1E",
                borderRadius: 16,
                paddingVertical: 16,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 17, fontWeight: "700" }}>Close</Text>
                  </TouchableOpacity>
              </View>
        </View>
      </Modal>

      {/* Leave group confirm */}
      <Modal
        visible={showLeaveConfirm}
        transparent
        animationType="fade"
        hardwareAccelerated
        onRequestClose={() => setShowLeaveConfirm(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setShowLeaveConfirm(false)}>
            <BlurView
              intensity={Platform.OS === "ios" ? 55 : 80}
              tint="dark"
              experimentalBlurMethod="dimezisBlurView"
              style={StyleSheet.absoluteFillObject}
            />
            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "rgba(0,0,0,0.72)" }]} />
          </Pressable>
          <View
            style={{
              backgroundColor: "#1C1C1E",
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              paddingHorizontal: 20,
              paddingTop: 18,
              paddingBottom: Math.max(insets.bottom, 16),
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 10 }}>
              <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 26, paddingRight: 12 }}>
                Leave this group?
              </Text>
              <TouchableOpacity
                onPress={() => setShowLeaveConfirm(false)}
                hitSlop={10}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: "#2C2C2E",
                  alignItems: "center",
                  justifyContent: "center",
                  marginTop: 2,
                }}
              >
                <Ionicons name="close" size={16} color="#9CA3AF" />
                  </TouchableOpacity>
              </View>
            <Text style={{ color: "#fff", fontSize: 14, lineHeight: 20, marginBottom: 22, opacity: 0.92 }}>
              You won't receive new updates from this group after leaving.
            </Text>
            <TouchableOpacity
              onPress={confirmLeaveGroup}
              disabled={leavingGroup}
              activeOpacity={0.85}
              style={{
                backgroundColor: ACCENT_BLUE,
                borderRadius: 28,
                paddingVertical: 15,
                alignItems: "center",
                marginBottom: 12,
                opacity: leavingGroup ? 0.7 : 1,
              }}
            >
              {leavingGroup ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Leave Group</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setShowLeaveConfirm(false)}
              activeOpacity={0.85}
              style={{
                borderRadius: 28,
                paddingVertical: 14,
                alignItems: "center",
                borderWidth: 1.5,
                borderColor: ACCENT_BLUE,
                backgroundColor: "transparent",
              }}
            >
              <Text style={{ color: ACCENT_BLUE, fontFamily: FONT.headingSemi, fontSize: 16 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Delete group confirm */}
      <Modal
        visible={showDeleteConfirm}
        transparent
        animationType="fade"
        hardwareAccelerated
        onRequestClose={() => setShowDeleteConfirm(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setShowDeleteConfirm(false)}>
            <BlurView
              intensity={Platform.OS === "ios" ? 55 : 80}
              tint="dark"
              experimentalBlurMethod="dimezisBlurView"
              style={StyleSheet.absoluteFillObject}
            />
            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "rgba(0,0,0,0.72)" }]} />
          </Pressable>
          <View
            style={{
              backgroundColor: "#1C1C1E",
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              paddingHorizontal: 20,
              paddingTop: 18,
              paddingBottom: Math.max(insets.bottom, 16),
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 10 }}>
              <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 26, paddingRight: 12 }}>
                Delete this group?
              </Text>
              <TouchableOpacity
                onPress={() => setShowDeleteConfirm(false)}
                hitSlop={10}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: "#2C2C2E",
                  alignItems: "center",
                  justifyContent: "center",
                  marginTop: 2,
                }}
              >
                <Ionicons name="close" size={16} color="#9CA3AF" />
              </TouchableOpacity>
            </View>
            <Text style={{ color: "#fff", fontSize: 14, lineHeight: 20, marginBottom: 22, opacity: 0.92 }}>
              This will permanently delete the group and its expense history. This action can't be undone.
            </Text>
            <TouchableOpacity
              onPress={confirmDeleteGroup}
              disabled={deletingGroup}
              activeOpacity={0.85}
              style={{
                backgroundColor: ACCENT_BLUE,
                borderRadius: 28,
                paddingVertical: 15,
                alignItems: "center",
                marginBottom: 12,
                opacity: deletingGroup ? 0.7 : 1,
              }}
            >
              {deletingGroup ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Delete Group</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setShowDeleteConfirm(false)}
              activeOpacity={0.85}
              style={{
                borderRadius: 28,
                paddingVertical: 14,
                alignItems: "center",
                borderWidth: 1.5,
                borderColor: ACCENT_BLUE,
                backgroundColor: "transparent",
              }}
            >
              <Text style={{ color: ACCENT_BLUE, fontFamily: FONT.headingSemi, fontSize: 16 }}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
      </Modal>

      {/* ── Edit Group Modal ── */}
      <Modal visible={showEditGroup} transparent animationType="slide" hardwareAccelerated onRequestClose={() => setShowEditGroup(false)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => { Keyboard.dismiss(); setShowEditGroup(false); }} />
          <View
            style={{
              backgroundColor: "#1C1C1E",
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              paddingHorizontal: 20,
              paddingTop: 18,
              paddingBottom: showEditGroup && keyboardInset > 0 ? 12 : Math.max(insets.bottom, 16),
              marginBottom: showEditGroup ? keyboardInset : 0,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 22 }}>
              <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 24 }}>Edit Group</Text>
              <TouchableOpacity
                onPress={() => { Keyboard.dismiss(); setShowEditGroup(false); }}
                hitSlop={10}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: "#2C2C2E",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="close" size={16} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            <View style={{ alignItems: "center", marginBottom: 22 }}>
              <View
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 48,
                  backgroundColor: "#2C2C2E",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <Image
                  source={{
                    uri: `https://api.dicebear.com/9.x/shapes/png?seed=${encodeURIComponent(group.name || group._id || "group")}&size=192`,
                  }}
                  style={{ width: 96, height: 96 }}
                />
              </View>
            </View>

            <View style={{ marginBottom: 22, position: "relative" }}>
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: -8,
                  left: 12,
                  zIndex: 2,
                  backgroundColor: "#1C1C1E",
                  paddingHorizontal: 6,
                }}
              >
                <Text style={{ color: "#8E8E93", fontSize: 12, fontWeight: "600" }}>Group Name</Text>
              </View>
              <TextInput
                value={editGroupForm.name}
                onChangeText={(v) => setEditGroupForm((p) => ({ ...p, name: v }))}
                placeholder="Group name"
                placeholderTextColor="#636366"
                style={{
                  color: "#fff",
                  fontSize: 16,
                  fontWeight: "600",
                  borderWidth: 1.5,
                  borderColor: "#3A3A3C",
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 16,
                }}
              />
            </View>

            <TouchableOpacity
              onPress={handleEditGroup}
              disabled={savingEditGroup}
              activeOpacity={0.85}
              style={{
                backgroundColor: ACCENT_BLUE,
                borderRadius: 28,
                paddingVertical: 15,
                alignItems: "center",
                opacity: savingEditGroup ? 0.7 : 1,
              }}
            >
              {savingEditGroup ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Save</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Invite / QR Modal ── */}
      <Modal visible={showInvite} transparent animationType="slide" hardwareAccelerated onRequestClose={() => setShowInvite(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}>
          <TouchableOpacity style={{ position: "absolute", inset: 0, flex: 1 }} activeOpacity={1} onPress={() => setShowInvite(false)} />
          <View style={[modalSheet, { position: "absolute", left: 0, right: 0, bottom: 0 }]}>
            <View style={modalHandle} />
            <Text style={modalTitle}>Invite to Group</Text>

            <View style={{ alignItems: "center", marginBottom: 24 }}>
              <View style={{ backgroundColor: "#fff", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#E5E7EB" }}>
                {inviteLink ? <QRCode value={inviteLink} size={180} /> : null}
              </View>
              <Text style={{ color: "#6B7280", fontSize: 12, marginTop: 10, textAlign: "center" }}>Scan to join <Text style={{ fontWeight: "700", color: "#111827" }}>{group.name}</Text></Text>
            </View>

            <View style={{ backgroundColor: "#F9FAFB", borderRadius: 12, padding: 12, marginBottom: 20, borderWidth: 1, borderColor: "#E5E7EB" }}>
              <Text style={{ color: "#374151", fontSize: 12, fontFamily: "monospace" }} numberOfLines={2}>{inviteLink}</Text>
            </View>

            <View style={modalButtons}>
              <TouchableOpacity onPress={() => setShowInvite(false)} style={modalCancelBtn}>
                <Text style={modalCancelText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleShareLink} style={modalConfirmBtn}>
                <Text style={modalConfirmText}>Share Link</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <ReceiptScannerModal
        visible={showGroupReceiptScanner}
        onClose={() => {
          setShowGroupReceiptScanner(false);
          setScanning(false);
        }}
        onConfirm={handleGroupReceiptConfirm}
        defaultCurrency={group?.currency || "INR"}
      />

    </View>
  );
}

// ============ Main TriCount Page ============
export default function TricountPage() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const backTo = getBackToParam(params);
  const { backendUser, isSignedIn } = useBackendAuth();
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const createGroupScrollRef = useRef(null);
  const createGroupMemberNameY = useRef(0);
  const createGroupMemberEmailY = useRef(0);
  const rawShareId = Array.isArray(params.shareId) ? params.shareId[0] : params.shareId;
  const shareIdParam = extractTricountShareId(rawShareId);
  const rawGroupId = Array.isArray(params.groupId) ? params.groupId[0] : params.groupId;
  const groupIdParam = rawGroupId ? String(rawGroupId).trim() : "";
  const rawPrefill = Array.isArray(params.prefill) ? params.prefill[0] : params.prefill;
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const createModalKeyboardInset = showCreate ? keyboardInset : 0;
  const createGroupFooterBottomPad = Math.max(16, insets.bottom + 16);
  const {
    sheetMaxHeight: createGroupSheetMaxHeight,
    scrollMaxHeight: createGroupScrollMaxHeight,
  } = getCreateGroupSheetLayout(createModalKeyboardInset, insets.bottom, insets.top);
  const navBarHeight = 64;
  const listBottomPadding = insets.bottom + navBarHeight + 28;
  const [homeBalanceSheet, setHomeBalanceSheet] = useState(null); // null | "get" | "pay"
  const [homeBalanceCurrency, setHomeBalanceCurrency] = useState("INR");
  const [homeSettlingKey, setHomeSettlingKey] = useState("");
  const [creating, setCreating] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [newGroup, setNewGroup] = useState({ name: "", description: "", currency: "INR", category: "general", members: [] });
  const [memberInput, setMemberInput] = useState("");
  const [memberEmailInput, setMemberEmailInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [deviceContacts, setDeviceContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsDenied, setContactsDenied] = useState(false);
  const [contactsError, setContactsError] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [createStep, setCreateStep] = useState("contacts"); // "contacts" | "details"
  const reopenCreateAfterPermissionRef = useRef(false);
  const [postCreateGroup, setPostCreateGroup] = useState(null);
  const [quickExp, setQuickExp] = useState({
    amount: "",
    description: "",
    categoryKey: "",
    categoryEmoji: "",
    date: null,
    paidByUserId: "",
    paidByMode: "single",
    paidByAmounts: {},
    splitMethod: "equal",
    splitAmongUserIds: [],
    exactSplits: {},
    sharesSplits: {},
    percentageSplits: {},
  });
  const [quickExpDraft, setQuickExpDraft] = useState({ description: "", categoryKey: "" });
  const [quickExpAdding, setQuickExpAdding] = useState(false);
  const [quickReceiptScanning, setQuickReceiptScanning] = useState(false);
  const [showReceiptScanner, setShowReceiptScanner] = useState(false);
  const [expenseSuccess, setExpenseSuccess] = useState(null);
  const [showQuickPaidBy, setShowQuickPaidBy] = useState(false);
  const [paidByStep, setPaidByStep] = useState("pick"); // "pick" | "multiple"
  const [paidByDraft, setPaidByDraft] = useState({
    mode: "single",
    selectedId: "",
    amounts: {},
  });
  const [showExpenseForSheet, setShowExpenseForSheet] = useState(false);
  const [showHowToSplit, setShowHowToSplit] = useState(false);
  const [splitDraft, setSplitDraft] = useState(emptySplitDraft());
  const postCreateKeyboardInset =
    postCreateGroup && !showHowToSplit && !showExpenseForSheet && !showQuickPaidBy ? keyboardInset : 0;
  const expenseForKeyboardInset = showExpenseForSheet ? keyboardInset : 0;
  const howToSplitKeyboardInset = showHowToSplit ? keyboardInset : 0;
  const paidByKeyboardInset = showQuickPaidBy && paidByStep === "multiple" ? keyboardInset : 0;

  const postCreateMembers = useMemo(() => {
    const members = postCreateGroup?.members || [];
    const myId = String(backendUser?._id || backendUser?.id || "");
    const seen = new Set();
    return members.map((m, index) => {
      let id = String(m.userId || m._id || m.name || `member-${index}`);
      if (seen.has(id)) id = `${id}-${index}`;
      seen.add(id);
      const isYou = id && myId && String(m.userId || m._id || "") === myId;
      return {
        id,
        name: isYou ? `${m.name || "You"} (You)` : (m.name || "Member"),
        shortName: isYou ? "You" : (m.name || "Member"),
        raw: m,
      };
    }).filter((m) => m.id);
  }, [postCreateGroup, backendUser]);

  const fetchContactsList = useCallback(async () => {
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
    return (data || [])
      .map((c) => {
        const name = (
          c.name ||
          [c.firstName, c.lastName].filter(Boolean).join(" ") ||
          ""
        ).trim();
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
  }, []);

  const loadDeviceContacts = useCallback(async ({ requestIfNeeded = true } = {}) => {
    if (Platform.OS === "web") {
      setDeviceContacts([]);
      setContactsDenied(false);
      setContactsError("Contacts are only available on the mobile app.");
      setContactsLoading(false);
      return false;
    }
    setContactsLoading(true);
    setContactsDenied(false);
    setContactsError("");
    try {
      let permission = await Contacts.getPermissionsAsync();
      if (permission.status !== "granted" && requestIfNeeded) {
        permission = await Contacts.requestPermissionsAsync();
      }
      if (permission.status !== "granted") {
        setContactsDenied(true);
        setDeviceContacts([]);
        return false;
      }
      const mapped = await fetchContactsList();
      setDeviceContacts(mapped);
      setContactsDenied(false);
      return true;
    } catch (err) {
      setDeviceContacts([]);
      setContactsError(getErrorMessage(err, "Could not load contacts. Rebuild the app if this keeps happening."));
      return false;
    } finally {
      setContactsLoading(false);
    }
  }, [fetchContactsList]);

  /**
   * Ask for contacts in-app via the system permission dialog (never jump to Settings).
   * Android often blocks that dialog under an RN Modal, so briefly hide then reopen.
   */
  const handleAllowContacts = useCallback(async () => {
    if (Platform.OS === "web") return;

    setContactsLoading(true);
    setContactsError("");
    setContactsDenied(false);
    try {
      let permission = await Contacts.getPermissionsAsync();
      if (permission.status === "granted") {
        const mapped = await fetchContactsList();
        setDeviceContacts(mapped);
        setContactsDenied(false);
        return;
      }

      // Hide modal so the OS permission dialog can show on top
      reopenCreateAfterPermissionRef.current = true;
      setShowCreate(false);
      await new Promise((r) => setTimeout(r, Platform.OS === "android" ? 450 : 200));

      permission = await Contacts.requestPermissionsAsync();

      setCreateStep("contacts");
      setShowCreate(true);
      reopenCreateAfterPermissionRef.current = false;

      if (permission.status !== "granted") {
        setContactsDenied(true);
        setDeviceContacts([]);
        return;
      }

      const mapped = await fetchContactsList();
      setDeviceContacts(mapped);
      setContactsDenied(false);
    } catch (err) {
      setCreateStep("contacts");
      setShowCreate(true);
      reopenCreateAfterPermissionRef.current = false;
      setContactsDenied(true);
      setContactsError(getErrorMessage(err, "Could not request contacts permission."));
    } finally {
      setContactsLoading(false);
    }
  }, [fetchContactsList]);

  // If app resumes mid-permission flow, reopen the same contacts screen
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (nextState) => {
      if (nextState !== "active" || !reopenCreateAfterPermissionRef.current) return;
      reopenCreateAfterPermissionRef.current = false;
      setCreateStep("contacts");
      setShowCreate(true);
      await loadDeviceContacts({ requestIfNeeded: false });
    });
    return () => sub.remove();
  }, [loadDeviceContacts]);

  const openCreateGroupModal = useCallback(async () => {
    Keyboard.dismiss();
    setContactSearch("");
    setCreateStep("contacts");
    setContactsError("");
    setContactsDenied(false);
    setContactsLoading(true);
    setShowCreate(true);

    if (Platform.OS === "web") {
      setContactsLoading(false);
      setContactsError("Contacts are only available on the mobile app.");
      return;
    }

    try {
      const existing = await Contacts.getPermissionsAsync();
      if (existing.status === "granted") {
        const mapped = await fetchContactsList();
        setDeviceContacts(mapped);
        setContactsDenied(false);
      } else {
        // Stay on this screen — user taps Allow Contacts for the system prompt
        setContactsDenied(true);
        setDeviceContacts([]);
      }
    } catch (err) {
      setContactsDenied(true);
      setContactsError(getErrorMessage(err, "Could not check contacts permission."));
    } finally {
      setContactsLoading(false);
    }
  }, [fetchContactsList]);

  const closeCreateGroupModal = useCallback(() => {
    Keyboard.dismiss();
    setShowCreate(false);
    setContactSearch("");
    setCreateStep("contacts");
    reopenCreateAfterPermissionRef.current = false;
  }, []);

  const filteredDeviceContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return deviceContacts;
    return deviceContacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [deviceContacts, contactSearch]);

  const filteredGroupsForPicker = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    const active = groups.filter((g) => !g.isArchived);
    if (!q) return active.slice(0, 8);
    return active
      .filter((g) => g.name?.toLowerCase().includes(q) || g.description?.toLowerCase().includes(q))
      .slice(0, 8);
  }, [groups, contactSearch]);

  const isContactSelected = useCallback(
    (contact) =>
      newGroup.members.some(
        (m) =>
          (m.contactId && m.contactId === contact.id) ||
          (contact.email && m.email && m.email.toLowerCase() === contact.email.toLowerCase()) ||
          (m.name === contact.name && (m.phone || "") === (contact.phone || ""))
      ),
    [newGroup.members]
  );

  const toggleContactMember = useCallback((contact) => {
    setNewGroup((prev) => {
      const selected = prev.members.some(
        (m) =>
          (m.contactId && m.contactId === contact.id) ||
          (contact.email && m.email && m.email.toLowerCase() === contact.email.toLowerCase()) ||
          (m.name === contact.name && (m.phone || "") === (contact.phone || ""))
      );
      if (selected) {
        return {
          ...prev,
          members: prev.members.filter(
            (m) =>
              !(
                (m.contactId && m.contactId === contact.id) ||
                (contact.email && m.email && m.email.toLowerCase() === contact.email.toLowerCase()) ||
                (m.name === contact.name && (m.phone || "") === (contact.phone || ""))
              )
          ),
        };
      }
      return {
        ...prev,
        members: [
          ...prev.members,
          {
            contactId: contact.id,
            name: contact.name,
            email: contact.email || "",
            phone: contact.phone || "",
            imageUri: contact.imageUri || null,
          },
        ],
      };
    });
  }, []);

  const searchDebounceRef = useRef(null);
  const handledShareIdRef = useRef("");
  const handledGroupIdRef = useRef("");
  const scanLockRef = useRef(false);

  // Join by QR / link
  const [showJoin, setShowJoin] = useState(false);
  const [joinTab, setJoinTab] = useState("scan"); // "scan" | "upload" | "link"
  const [joinUrl, setJoinUrl] = useState("");
  const [joining, setJoining] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const resetJoinScanner = useCallback(() => {
    scanLockRef.current = false;
    setScanned(false);
  }, []);

  const fetchGroups = useCallback(async () => {
    if (!isSignedIn) return;

    try {
      const data = await getMyGroupsAPI();
      const list = data.groups || data.data || [];
      const sorted = [...list].sort((a, b) => {
        const aFav = a?.isFavorite ? 1 : 0;
        const bFav = b?.isFavorite ? 1 : 0;
        if (aFav !== bFav) return bFav - aFav;

        const aTime = new Date(a?.lastActivity || a?.updatedAt || a?.createdAt || 0).getTime();
        const bTime = new Date(b?.lastActivity || b?.updatedAt || b?.createdAt || 0).getTime();
        return bTime - aTime;
      });
      setGroups(sorted);
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useAIRefresh(["bills"], fetchGroups);

  useEffect(() => {
    if (!isSignedIn) return;
    fetchGroups();
  }, [fetchGroups, isSignedIn]);

  const leaveTricount = useCallback(() => {
    goBackTo(router, backTo, BACK_TO_HOME);
  }, [router, backTo]);

  const interceptTricountBack = useCallback(() => {
    if (expenseSuccess) {
      setExpenseSuccess(null);
      return true;
    }
    if (selectedGroup) {
      setSelectedGroup(null);
      fetchGroups();
      return true;
    }
    if (showCreate) {
      closeCreateGroupModal();
      return true;
    }
    if (showJoin) {
      setShowJoin(false);
      resetJoinScanner();
      return true;
    }
    if (homeBalanceSheet) {
      setHomeBalanceSheet(null);
      return true;
    }
    return false;
  }, [
    expenseSuccess,
    selectedGroup,
    showCreate,
    showJoin,
    homeBalanceSheet,
    fetchGroups,
    closeCreateGroupModal,
    resetJoinScanner,
  ]);

  const { activeTab: homeTab, openTab: setHomeTab } = useSectionBackStack({
    initialTab: "groups",
    onLeave: leaveTricount,
    interceptBack: interceptTricountBack,
  });

  useEffect(() => {
    if (!groupIdParam || !isSignedIn) return;

    // Deep link (e.g. from a notification) opens the group exactly once. Without this guard the
    // effect re-ran whenever `groups` refreshed after tapping Back, re-selecting the group and
    // trapping the user on the group screen.
    if (handledGroupIdRef.current === groupIdParam) return;

    const openGroup = async () => {
      const fromList = groups.find((g) => String(g._id) === groupIdParam);
      if (fromList) {
        handledGroupIdRef.current = groupIdParam;
        setSelectedGroup(fromList);
        return;
      }

      handledGroupIdRef.current = groupIdParam;
      try {
        const data = await getGroupByIdAPI(groupIdParam);
        const group = data.group || data.data || data;
        if (group?._id) {
          setSelectedGroup(group);
          setGroups((prev) => {
            const exists = prev.some((g) => String(g._id) === String(group._id));
            return exists ? prev : [group, ...prev];
          });
        }
      } catch {
        Alert.alert("Group not found", "This split bill group may have been removed.");
      } finally {
        handledGroupIdRef.current = groupIdParam;
      }
    };

    void openGroup();
  }, [groupIdParam, groups, isSignedIn]);

  // Pre-fill group creation from event "Split Costs" deeplink
  useEffect(() => {
    if (!rawPrefill) return;
    try {
      const prefill = JSON.parse(rawPrefill);
      if (prefill.name) {
        const raw = Array.isArray(prefill.members) ? prefill.members : [];
        const seen = new Set();
        const uniqueMembers = [];
        for (const m of raw) {
          const key = String(m.userId || m.email || m.name || "").trim().toLowerCase();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          uniqueMembers.push(m);
        }
        setNewGroup((prev) => ({
          ...prev,
          name: prefill.name,
          members: uniqueMembers,
        }));
        openCreateGroupModal();
      }
    } catch {}
  }, [rawPrefill, openCreateGroupModal]);

  useEffect(() => { SystemUI.setBackgroundColorAsync("#000000"); }, []);

  useEffect(() => {
    if (!selectedGroup) return;
    loadDeviceContacts({ requestIfNeeded: false }).catch(() => {});
  }, [selectedGroup, loadDeviceContacts]);

  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 300);
    return () => clearTimeout(searchDebounceRef.current);
  }, [searchQuery]);

  const filteredGroups = useMemo(() => {
    const active = groups.filter((g) => showArchived ? g.isArchived : !g.isArchived);
    if (!debouncedQuery) return active;
    const q = debouncedQuery.toLowerCase();
    return active.filter(
      (g) =>
        g.name?.toLowerCase().includes(q) ||
        g.category?.toLowerCase().includes(q) ||
        g.description?.toLowerCase().includes(q)
    );
  }, [groups, debouncedQuery, showArchived]);

  const archivedCount = useMemo(() => groups.filter((g) => g.isArchived).length, [groups]);

  const homeBalanceSummary = useMemo(() => {
    const active = groups.filter((g) => !g.isArchived);
    const byCurrency = {};
    active.forEach((g) => {
      const cur = g.currency || "INR";
      if (!byCurrency[cur]) byCurrency[cur] = { get: 0, pay: 0, count: 0 };
      byCurrency[cur].count += 1;
      const bal = Number(g.yourBalance) || 0;
      if (bal > 0.01) byCurrency[cur].get += bal;
      else if (bal < -0.01) byCurrency[cur].pay += Math.abs(bal);
    });

    const currencyRank = (code) => {
      if (code === "INR") return 0;
      if (code === "USD") return 1;
      return 2;
    };

    const rows = Object.entries(byCurrency)
      .map(([currency, row]) => ({
        currency,
        willGet: Math.round(row.get * 100) / 100,
        needPay: Math.round(row.pay * 100) / 100,
        count: row.count,
      }))
      .sort((a, b) => {
        const ta = a.willGet + a.needPay;
        const tb = b.willGet + b.needPay;
        if (tb !== ta) return tb - ta;
        if (b.count !== a.count) return b.count - a.count;
        return currencyRank(a.currency) - currencyRank(b.currency);
      });

    const getRows = rows.filter((r) => r.willGet >= 0.01);
    const payRows = rows.filter((r) => r.needPay >= 0.01);
    const netRows = rows
      .map((r) => ({
        currency: r.currency,
        netGet: Math.max(0, Math.round((r.willGet - r.needPay) * 100) / 100),
        netPay: Math.max(0, Math.round((r.needPay - r.willGet) * 100) / 100),
      }))
      .filter((r) => r.netGet >= 0.01 || r.netPay >= 0.01);

    const primary = rows[0]?.currency || "INR";
    const willGetTotal = getRows.reduce((s, r) => s + r.willGet, 0);
    const needPayTotal = payRows.reduce((s, r) => s + r.needPay, 0);
    const settled = getRows.length === 0 && payRows.length === 0;

    let overallText = "All settled up!";
    if (!settled) {
      const getLabel = formatMultiCurrencyAmounts(
        netRows.filter((r) => r.netGet >= 0.01),
        "netGet",
        primary
      );
      const payLabel = formatMultiCurrencyAmounts(
        netRows.filter((r) => r.netPay >= 0.01),
        "netPay",
        primary
      );
      const hasGet = netRows.some((r) => r.netGet >= 0.01);
      const hasPay = netRows.some((r) => r.netPay >= 0.01);
      if (hasGet && hasPay) overallText = `Overall · get ${getLabel} · pay ${payLabel}`;
      else if (hasGet) overallText = `Overall, you will get ${getLabel}`;
      else overallText = `Overall, you need to pay ${payLabel}`;
    }

    return {
      currency: primary,
      currencies: rows.map((r) => r.currency),
      rows,
      getRows,
      payRows,
      willGet: Math.round(willGetTotal * 100) / 100,
      needPay: Math.round(needPayTotal * 100) / 100,
      willGetLabel: formatMultiCurrencyAmounts(getRows, "willGet", primary),
      needPayLabel: formatMultiCurrencyAmounts(payRows, "needPay", primary),
      multiCurrency: rows.length > 1,
      settled,
      overallText,
    };
  }, [groups]);

  useEffect(() => {
    const codes = homeBalanceSummary.currencies || [];
    if (!codes.length) {
      if (homeBalanceCurrency !== "INR") setHomeBalanceCurrency("INR");
      return;
    }
    if (!codes.includes(homeBalanceCurrency)) {
      setHomeBalanceCurrency(homeBalanceSummary.currency || codes[0]);
    }
  }, [homeBalanceSummary, homeBalanceCurrency]);

  const homeBalanceView = useMemo(() => {
    const code = homeBalanceCurrency || homeBalanceSummary.currency || "INR";
    const row =
      (homeBalanceSummary.rows || []).find((r) => r.currency === code) || {
        currency: code,
        willGet: 0,
        needPay: 0,
      };
    const net = Math.round((row.willGet - row.needPay) * 100) / 100;
    const settled = row.willGet < 0.01 && row.needPay < 0.01;
    let overallText = "All settled up!";
    if (!settled) {
      overallText =
        net >= 0
          ? `Overall, you will get ${formatCurrency(net, code)}`
          : `Overall, you need to pay ${formatCurrency(Math.abs(net), code)}`;
    }
    return {
      currency: code,
      willGet: row.willGet,
      needPay: row.needPay,
      settled,
      overallText,
      willGetLabel: formatCurrency(row.willGet, code),
      needPayLabel: formatCurrency(row.needPay, code),
    };
  }, [homeBalanceSummary, homeBalanceCurrency]);

  const homeGetRows = useMemo(() => {
    const myId = String(backendUser?._id || backendUser?.id || "");
    const rows = [];
    groups
      .filter((g) => !g.isArchived)
      .forEach((g) => {
        const currency = g.currency || "INR";
        const fromApi = Array.isArray(g.youGetFrom) ? g.youGetFrom : null;
        if (fromApi) {
          fromApi.forEach((d, i) => {
            const amount = Number(d.amount) || 0;
            if (amount < 0.01) return;
            rows.push({
              key: `get-${g._id}-${d.userId || i}`,
              groupId: g._id,
              groupName: g.name || "Group",
              shareId: g.shareId,
              currency,
              userId: String(d.userId || ""),
              name: d.name || "Member",
              amount,
            });
          });
          return;
        }
        // Fallback when list payload has no debt breakdown: show group net only.
        const bal = Number(g.yourBalance) || 0;
        if (bal > 0.01) {
          const other = (g.members || []).find((m) => String(m.userId) !== myId);
          rows.push({
            key: `get-fallback-${g._id}`,
            groupId: g._id,
            groupName: g.name || "Group",
            shareId: g.shareId,
            currency,
            userId: String(other?.userId || ""),
            name: other?.name || "Member",
            amount: bal,
          });
        }
      });
    return rows.sort((a, b) => b.amount - a.amount);
  }, [groups, backendUser]);

  const homePayRows = useMemo(() => {
    const myId = String(backendUser?._id || backendUser?.id || "");
    const rows = [];
    groups
      .filter((g) => !g.isArchived)
      .forEach((g) => {
        const currency = g.currency || "INR";
        const fromApi = Array.isArray(g.youPayTo) ? g.youPayTo : null;
        if (fromApi) {
          fromApi.forEach((d, i) => {
            const amount = Number(d.amount) || 0;
            if (amount < 0.01) return;
            rows.push({
              key: `pay-${g._id}-${d.userId || i}`,
              groupId: g._id,
              groupName: g.name || "Group",
              shareId: g.shareId,
              currency,
              userId: String(d.userId || ""),
              name: d.name || "Member",
              amount,
            });
          });
          return;
        }
        const bal = Number(g.yourBalance) || 0;
        if (bal < -0.01) {
          const other = (g.members || []).find((m) => String(m.userId) !== myId);
          rows.push({
            key: `pay-fallback-${g._id}`,
            groupId: g._id,
            groupName: g.name || "Group",
            shareId: g.shareId,
            currency,
            userId: String(other?.userId || ""),
            name: other?.name || "Member",
            amount: Math.abs(bal),
          });
        }
      });
    return rows.sort((a, b) => b.amount - a.amount);
  }, [groups, backendUser]);

  const handleHomeMarkReceived = useCallback(async (row) => {
    if (!row?.groupId || !row?.userId || !(row.amount > 0)) return;
    const myId = String(backendUser?._id || backendUser?.id || "");
    if (!myId) return;
    setHomeSettlingKey(row.key);
    try {
      await addSettlementAPI(row.groupId, {
        fromUserId: row.userId,
        toUserId: myId,
        amount: row.amount,
      });
      await fetchGroups();
      playSuccessSound();
      showLocalNotification({
        title: "Marked as Received",
        body: `Received ${formatCurrency(row.amount, row.currency)} from ${row.name}`,
        channelId: "groups",
      }).catch(() => {});
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to mark as received"));
    } finally {
      setHomeSettlingKey("");
    }
  }, [backendUser, fetchGroups]);

  const handleHomeSettlePay = useCallback(async (row) => {
    if (!row?.groupId || !row?.userId || !(row.amount > 0)) return;
    const myId = String(backendUser?._id || backendUser?.id || "");
    if (!myId) return;
    setHomeSettlingKey(row.key);
    try {
      await addSettlementAPI(row.groupId, {
        fromUserId: myId,
        toUserId: row.userId,
        amount: row.amount,
      });
      await fetchGroups();
      showLocalNotification({
        title: "Settled Up",
        body: `Marked ${formatCurrency(row.amount, row.currency)} paid to ${row.name}`,
        channelId: "groups",
      }).catch(() => {});
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to settle up"));
    } finally {
      setHomeSettlingKey("");
    }
  }, [backendUser, fetchGroups]);

  const handleHomeSendReminder = useCallback((row) => {
    const amountLabel = formatCurrency(row.amount, row.currency);
    const group = (groups || []).find((g) => String(g._id) === String(row.groupId));
    const member =
      (group?.members || []).find(
        (m) => String(m.userId || m._id || "") === String(row.userId)
      ) || {};
    const matched = findDeviceContact(
      {
        ...member,
        name: row.name,
        phone: member.phone || member.phoneNumber,
        email: member.email,
      },
      deviceContacts
    );
    const phone = member.phone || member.phoneNumber || matched?.phone || "";
    const creditorName =
      backendUser?.fullName ||
      backendUser?.name ||
      backendUser?.username ||
      "a PlayFlash member";
    Alert.alert(
      "WhatsApp Reminder",
      `Open WhatsApp with a PlayFlash payment due note for ${row.name} (${amountLabel})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Open WhatsApp",
          onPress: () => {
            openWhatsAppPaymentReminder({
              phone,
              debtorName: row.name,
              amountLabel,
              groupName: row.groupName,
              shareId: row.shareId,
              creditorName,
            }).catch(() => {});
          },
        },
      ]
    );
  }, [groups, deviceContacts, backendUser]);

  const groupListSubtitle = useCallback((g) => {
    const expenseCount = g.expenseCount || (g.expenses || []).length;
    if (!expenseCount) return "No expenses added yet";
    const bal = Number(g.yourBalance) || 0;
    if (bal > 0.01) return `You will get ${formatCurrency(bal, g.currency || "INR")}`;
    if (bal < -0.01) return `You need to pay ${formatCurrency(Math.abs(bal), g.currency || "INR")}`;
    return "All settled up!";
  }, []);

  const homeHistorySections = useMemo(() => {
    const myId = String(backendUser?._id || backendUser?.id || "");
    const memberName = (g, userId, fallback = "") => {
      const id = String(userId || "");
      if (id && myId && id === myId) return "You";
      const hit = (g.members || []).find((m) => String(m.userId || m._id || "") === id);
      return hit?.name || fallback || "Member";
    };
    const monthTitle = (d) => {
      try {
        return new Date(d).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      } catch {
        return "History";
      }
    };
    const stampLabel = (d) => {
      try {
        const date = new Date(d);
        if (Number.isNaN(date.getTime())) return "";
        const day = date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
        const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase();
        return `${day}, ${time}`;
      } catch {
        return "";
      }
    };

    const items = [];
    groups.forEach((g) => {
      if (g?.isArchived) return;
      const groupName = g.name || "Group";
      const currency = g.currency || "INR";

      (g.settlements || []).forEach((s, i) => {
        const fromId = String(s.fromUserId || "");
        const toId = String(s.toUserId || "");
        const amount = Number(s.amount) || 0;
        const when = s.createdAt || s.settledAt || s.date;
        if (!(amount > 0)) return;
        // Include settlements that involve me (either direction).
        const involvesMe = !!myId && (fromId === myId || toId === myId);
        if (!involvesMe) return;

        if (toId === myId && fromId !== myId) {
          const fromName = memberName(g, fromId, s.fromName);
          items.push({
            id: `set-${g._id}-${s._id || i}`,
            sort: new Date(when || 0).getTime() || 0,
            month: monthTitle(when || Date.now()),
            avatarName: fromName,
            title: `${fromName} paid you in '${groupName}'`,
            status: `Marked as Received ${formatCurrency(amount, currency)}`,
            statusColor: "#22C55E",
            timeLabel: stampLabel(when),
            groupId: g._id,
          });
        } else if (fromId === myId && toId !== myId) {
          const toName = memberName(g, toId, s.toName);
          items.push({
            id: `set-${g._id}-${s._id || i}`,
            sort: new Date(when || 0).getTime() || 0,
            month: monthTitle(when || Date.now()),
            avatarName: "You",
            title: `You paid ${toName} in '${groupName}'`,
            status: `Settled ${formatCurrency(amount, currency)}`,
            statusColor: "#22C55E",
            timeLabel: stampLabel(when),
            groupId: g._id,
          });
        }
      });

      (g.expenses || []).forEach((exp, i) => {
        const paidById = String(exp.paidBy?.userId || exp.paidBy || "");
        const iPaid = !!myId && paidById === myId;
        const mySplit = (exp.splits || []).find((s) => String(s.userId) === myId);
        const involved =
          iPaid ||
          !!mySplit ||
          (!(exp.splits || []).length && !!myId); // equal-split fallback if splits omitted
        if (myId && !involved) return;

        const myShare = Number(mySplit?.amount);
        const share = Number.isFinite(myShare)
          ? myShare
          : (exp.splits || []).length
            ? (Number(exp.amount) || 0) / (exp.splits || []).length
            : 0;
        const paidAmt = iPaid ? Number(exp.amount) || 0 : 0;
        const net = Math.round((paidAmt - share) * 100) / 100;
        const when = exp.expenseDate || exp.date || exp.createdAt;
        const payerName = iPaid ? "You" : memberName(g, paidById, exp.paidBy?.name);

        let status = "";
        let statusColor = "#22C55E";
        if (Math.abs(net) < 0.01) {
          status = "Settled";
          statusColor = "#8E8E93";
        } else if (net > 0) {
          status = `You get back ${formatCurrency(net, currency)}`;
          statusColor = "#22C55E";
        } else {
          status = `You need to pay ${formatCurrency(Math.abs(net), currency)}`;
          statusColor = "#EF4444";
        }

        items.push({
          id: `exp-${g._id}-${exp._id || i}`,
          sort: new Date(when || 0).getTime() || 0,
          month: monthTitle(when || Date.now()),
          avatarName: payerName,
          title: iPaid
            ? `You added an expense in '${groupName}'`
            : `${payerName} added an expense in '${groupName}'`,
          status,
          statusColor,
          timeLabel: stampLabel(when),
          groupId: g._id,
        });
      });
    });

    items.sort((a, b) => b.sort - a.sort);
    const capped = items.slice(0, 80);
    const sections = [];
    const map = new Map();
    capped.forEach((item) => {
      if (!map.has(item.month)) {
        const section = { title: item.month, data: [] };
        map.set(item.month, section);
        sections.push(section);
      }
      map.get(item.month).data.push(item);
    });
    return sections;
  }, [groups, backendUser]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchGroups();
    setRefreshing(false);
  };

  const handleCreate = async () => {
    if (!newGroup.name.trim()) return Alert.alert("Error", "Group name is required");
    setCreating(true);
    try {
      const creatorName = backendUser?.username || backendUser?.name || backendUser?.email || "User";
      const myId = String(backendUser?._id || backendUser?.id || "");

      const data = await createGroupAPI({
        ...newGroup,
        creatorName,
        members: newGroup.members.map((m) => ({
          userId: m.userId ? String(m.userId) : "",
          name: m.name,
          email: m.email || "",
          phone: m.phone || m.phoneNumber || "",
        })),
      });
      const created = data.group || data.data || data;
      setGroups((prev) => [created, ...prev]);
      closeCreateGroupModal();
      setNewGroup({ name: "", description: "", currency: "INR", category: "general", members: [] });
      setMemberInput("");
      setMemberEmailInput("");
      setCreateStep("contacts");
      setDeviceContacts([]);
      setQuickExp({
        amount: "",
        description: "",
        categoryKey: "",
        categoryEmoji: "",
        date: null,
        paidByUserId: myId,
        paidByMode: "single",
        paidByAmounts: {},
        splitMethod: "equal",
        splitAmongUserIds: [],
        exactSplits: {},
        sharesSplits: {},
        percentageSplits: {},
      });
      setQuickExpDraft({ description: "", categoryKey: "" });
      setQuickReceiptScanning(false);
      setSplitDraft(emptySplitDraft());
      setPaidByDraft({ mode: "single", selectedId: myId, amounts: {} });
      setPaidByStep("pick");
      setShowQuickPaidBy(false);
      setShowExpenseForSheet(false);
      setShowHowToSplit(false);
      setPostCreateGroup(created);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to create group"));
    } finally {
      setCreating(false);
    }
  };

  const closePostCreateExpense = useCallback(() => {
    const g = postCreateGroup;
    setPostCreateGroup(null);
    setShowQuickPaidBy(false);
    setPaidByStep("pick");
    setShowExpenseForSheet(false);
    setShowHowToSplit(false);
    setQuickExpDraft({ description: "", categoryKey: "" });
    setQuickReceiptScanning(false);
    setSplitDraft(emptySplitDraft());
    setPaidByDraft({ mode: "single", selectedId: "", amounts: {} });
    setQuickExp({
      amount: "",
      description: "",
      categoryKey: "",
      categoryEmoji: "",
      date: null,
      paidByUserId: "",
      paidByMode: "single",
      paidByAmounts: {},
      splitMethod: "equal",
      splitAmongUserIds: [],
      exactSplits: {},
      sharesSplits: {},
      percentageSplits: {},
    });
    if (g) setSelectedGroup(g);
  }, [postCreateGroup]);

  const setPostCreateCurrency = useCallback(async (code) => {
    const next = code === "USD" ? "USD" : "INR";
    setNewGroup((prev) => ({ ...prev, currency: next }));
    setPostCreateGroup((prev) => (prev ? { ...prev, currency: next } : prev));
    if (!postCreateGroup?._id) return;
    try {
      const res = await updateGroupAPI(postCreateGroup._id, { currency: next });
      if (res?.group) {
        setPostCreateGroup((prev) =>
          prev
            ? {
                ...prev,
                ...res.group,
                currency: res.group.currency || next,
              }
            : prev
        );
      }
    } catch {
      // Keep local selection even if persist fails.
    }
  }, [postCreateGroup?._id]);

  const openExpenseForSheet = useCallback(() => {
    setQuickExpDraft({
      description: quickExp.description || "",
      categoryKey: quickExp.categoryKey || "",
    });
    setShowExpenseForSheet(true);
  }, [quickExp.description, quickExp.categoryKey]);

  const openWhoPaidSheet = useCallback(() => {
    const myId = String(backendUser?._id || backendUser?.id || "");
    const ids = postCreateMembers.map((m) => m.id);
    const mode = quickExp.paidByMode === "multiple" ? "multiple" : "single";
    setPaidByDraft({
      mode,
      selectedId: String(quickExp.paidByUserId || myId),
      amounts: {
        ...Object.fromEntries(ids.map((id) => [id, ""])),
        ...(quickExp.paidByAmounts || {}),
      },
    });
    setPaidByStep(mode === "multiple" ? "multiple" : "pick");
    setShowQuickPaidBy(true);
  }, [backendUser, postCreateMembers, quickExp.paidByMode, quickExp.paidByUserId, quickExp.paidByAmounts]);

  const confirmWhoPaidSheet = useCallback(() => {
    if (paidByStep === "multiple" || paidByDraft.mode === "multiple") {
      const amount = parseFloat(quickExp.amount) || 0;
      const added = postCreateMembers.reduce(
        (s, m) => s + (parseFloat(paidByDraft.amounts[m.id]) || 0),
        0
      );
      if (!postCreateMembers.some((m) => parseFloat(paidByDraft.amounts[m.id]) > 0)) {
        Alert.alert("Enter amounts", "Add how much each person paid.");
        return;
      }
      if (amount > 0 && Math.abs(added - amount) > 0.05) {
        Alert.alert(
          "Amounts don't match",
          `Paid total ${added.toFixed(2)} must equal expense ${amount.toFixed(2)}.`
        );
        return;
      }
      const firstPayer =
        postCreateMembers.find((m) => parseFloat(paidByDraft.amounts[m.id]) > 0)?.id ||
        paidByDraft.selectedId;
      setQuickExp((p) => ({
        ...p,
        paidByMode: "multiple",
        paidByAmounts: { ...paidByDraft.amounts },
        paidByUserId: firstPayer,
      }));
    } else {
      if (!paidByDraft.selectedId) {
        Alert.alert("Who paid?", "Select who paid for this expense.");
        return;
      }
      setQuickExp((p) => ({
        ...p,
        paidByMode: "single",
        paidByUserId: paidByDraft.selectedId,
        paidByAmounts: {},
      }));
    }
    setShowQuickPaidBy(false);
    setPaidByStep("pick");
    Keyboard.dismiss();
  }, [paidByStep, paidByDraft, quickExp.amount, postCreateMembers]);

  const confirmExpenseForSheet = useCallback(() => {
    const chip = QUICK_EXPENSE_CATEGORIES.find((c) => c.key === quickExpDraft.categoryKey);
    const desc = quickExpDraft.description.trim() || chip?.label || "";
    if (!desc) {
      Alert.alert("Description required", "Tell us what this expense is for.");
      return;
    }
    setQuickExp((p) => ({
      ...p,
      description: desc,
      categoryKey: quickExpDraft.categoryKey || "",
      categoryEmoji: chip?.emoji || "",
    }));
    setShowExpenseForSheet(false);
    Keyboard.dismiss();
  }, [quickExpDraft]);

  const openHowToSplit = useCallback(() => {
    const ids = postCreateMembers.map((m) => m.id);
    const prevIds = quickExp.splitAmongUserIds?.length ? quickExp.splitAmongUserIds : ids;
    setSplitDraft({
      method: quickExp.splitMethod || "equal",
      selectedIds: prevIds.filter((id) => ids.includes(id)),
      exact: {
        ...Object.fromEntries(ids.map((id) => [id, ""])),
        ...(quickExp.exactSplits || {}),
      },
      shares: {
        ...Object.fromEntries(ids.map((id) => [id, "0"])),
        ...(quickExp.sharesSplits || {}),
      },
      percentage: {
        ...Object.fromEntries(ids.map((id) => [id, ""])),
        ...(quickExp.percentageSplits || {}),
      },
    });
    setShowHowToSplit(true);
  }, [postCreateMembers, quickExp]);

  const confirmHowToSplit = useCallback(() => {
    const method = splitDraft.method || "equal";
    if (method === "equal") {
      if (!splitDraft.selectedIds.length) {
        Alert.alert("Select people", "Pick at least one person to split with.");
        return;
      }
    }
    if (method === "exact") {
      const total = splitDraft.selectedIds.reduce(
        (s, id) => s + (parseFloat(splitDraft.exact[id]) || 0),
        0
      );
      const amount = parseFloat(quickExp.amount) || 0;
      if (amount > 0 && Math.abs(total - amount) > 0.05) {
        Alert.alert("Amounts don't match", `Entered ${total.toFixed(2)} but expense is ${amount.toFixed(2)}.`);
        return;
      }
      if (!splitDraft.selectedIds.some((id) => parseFloat(splitDraft.exact[id]) > 0)) {
        Alert.alert("Enter amounts", "Add an amount for at least one person.");
        return;
      }
    }
    if (method === "shares") {
      const totalShares = splitDraft.selectedIds.reduce(
        (s, id) => s + (parseFloat(splitDraft.shares[id]) || 0),
        0
      );
      if (totalShares <= 0) {
        Alert.alert("Add shares", "Give at least one person a share.");
        return;
      }
    }
    if (method === "percentage") {
      const totalPct = splitDraft.selectedIds.reduce(
        (s, id) => s + (parseFloat(splitDraft.percentage[id]) || 0),
        0
      );
      if (Math.abs(totalPct - 100) > 0.5) {
        Alert.alert("Percentages must total 100%", `Currently ${totalPct.toFixed(1)}%.`);
        return;
      }
    }

    const activeIds =
      method === "equal"
        ? splitDraft.selectedIds
        : splitDraft.selectedIds.length
          ? splitDraft.selectedIds
          : postCreateMembers.map((m) => m.id);

    setQuickExp((p) => ({
      ...p,
      splitMethod: method,
      splitAmongUserIds: activeIds,
      exactSplits: { ...splitDraft.exact },
      sharesSplits: { ...splitDraft.shares },
      percentageSplits: { ...splitDraft.percentage },
    }));
    setShowHowToSplit(false);
    Keyboard.dismiss();
  }, [splitDraft, quickExp.amount, postCreateMembers]);

  const buildQuickSplitsForAmount = useCallback((portionAmount, totalAmount) => {
    let method = quickExp.splitMethod || "equal";
    const members = postCreateGroup?.members || [];
    const myId = String(backendUser?._id || backendUser?.id || "");
    const paidBy = String(quickExp.paidByUserId || myId);
    const allIds = members
      .map((m) => String(m.userId || m._id || m.name || ""))
      .filter(Boolean);
    const fallbackIds = allIds.length ? [...new Set(allIds)] : [paidBy];
    let ids =
      quickExp.splitAmongUserIds?.length
        ? quickExp.splitAmongUserIds.filter((id) => fallbackIds.includes(id))
        : fallbackIds;
    if (!ids.length) ids = fallbackIds;

    let splits = [];
    if (method === "equal") {
      splits = ids.map((userId) => ({ userId }));
    } else if (method === "exact") {
      const scale = totalAmount > 0 ? portionAmount / totalAmount : 0;
      splits = ids.map((userId) => ({
        userId,
        amount: Math.round((parseFloat(quickExp.exactSplits?.[userId] || "0") || 0) * scale * 100) / 100,
      }));
      const sumExact = splits.reduce((sum, s) => sum + s.amount, 0);
      const drift = Math.round((portionAmount - sumExact) * 100) / 100;
      if (splits.length && Math.abs(drift) >= 0.01) {
        splits[0] = { ...splits[0], amount: Math.round((splits[0].amount + drift) * 100) / 100 };
      }
    } else if (method === "percentage") {
      splits = ids.map((userId) => ({
        userId,
        percentage: parseFloat(quickExp.percentageSplits?.[userId] || "0") || 0,
      }));
    } else if (method === "shares") {
      const rawShares = ids.map((userId) => ({
        userId,
        shares: parseInt(quickExp.sharesSplits?.[userId] || "0", 10) || 0,
      }));
      const totalShares = rawShares.reduce((s, r) => s + r.shares, 0);
      if (totalShares <= 0) {
        return { error: "Give at least one person a share." };
      }
      splits = rawShares.map((r) => ({
        userId: r.userId,
        amount: Math.round((r.shares / totalShares) * portionAmount * 100) / 100,
      }));
      method = "exact";
    }
    return { method, splits, ids };
  }, [quickExp, postCreateGroup, backendUser]);

  const handleQuickAddExpense = useCallback(async () => {
    if (!postCreateGroup?._id) return;
    const amount = parseFloat(quickExp.amount);
    if (!quickExp.amount || Number.isNaN(amount) || amount <= 0) {
      return Alert.alert("Amount required", "Enter an amount to split.");
    }
    if (!quickExp.description.trim()) {
      return Alert.alert("Description required", "What is this expense for?");
    }
    const myId = String(backendUser?._id || backendUser?.id || "");

    const multiPayers =
      quickExp.paidByMode === "multiple"
        ? postCreateMembers
            .map((m) => ({ userId: m.id, amount: parseFloat(quickExp.paidByAmounts?.[m.id]) || 0 }))
            .filter((p) => p.amount > 0)
        : [];

    if (quickExp.paidByMode === "multiple") {
      if (!multiPayers.length) {
        return Alert.alert("Who paid?", "Enter how much each person paid.");
      }
      const paidSum = multiPayers.reduce((s, p) => s + p.amount, 0);
      if (Math.abs(paidSum - amount) > 0.05) {
        return Alert.alert(
          "Paid amounts don't match",
          `Paid total ${paidSum.toFixed(2)} must equal ${amount.toFixed(2)}.`
        );
      }
    } else if (!String(quickExp.paidByUserId || myId)) {
      return Alert.alert("Who paid?", "Select who paid for this expense.");
    }

    if (quickExp.splitMethod === "exact") {
      const sumExact = (quickExp.splitAmongUserIds?.length
        ? quickExp.splitAmongUserIds
        : postCreateMembers.map((m) => m.id)
      ).reduce((s, id) => s + (parseFloat(quickExp.exactSplits?.[id]) || 0), 0);
      if (Math.abs(sumExact - amount) > 0.05) {
        return Alert.alert(
          "Amounts don't match",
          `Split total ${sumExact.toFixed(2)} must equal ${amount.toFixed(2)}.`
        );
      }
    }
    if (quickExp.splitMethod === "percentage") {
      const pctTotal = (quickExp.splitAmongUserIds?.length
        ? quickExp.splitAmongUserIds
        : postCreateMembers.map((m) => m.id)
      ).reduce((s, id) => s + (parseFloat(quickExp.percentageSplits?.[id]) || 0), 0);
      if (Math.abs(pctTotal - 100) > 0.5) {
        return Alert.alert("Percentages must total 100%", `Currently ${pctTotal.toFixed(1)}%.`);
      }
    }
    if (quickExp.splitMethod === "shares") {
      const totalShares = (quickExp.splitAmongUserIds?.length
        ? quickExp.splitAmongUserIds
        : postCreateMembers.map((m) => m.id)
      ).reduce((s, id) => s + (parseInt(quickExp.sharesSplits?.[id] || "0", 10) || 0), 0);
      if (totalShares <= 0) {
        return Alert.alert("Add shares", "Give at least one person a share.");
      }
    }

    const chip = QUICK_EXPENSE_CATEGORIES.find((c) => c.key === quickExp.categoryKey);
    const category = normalizeExpenseCategory(
      chip?.api || inferExpenseCategoryFromText(quickExp.description, "")
    );
    const baseDesc = quickExp.description.trim();

    const expenseChunks =
      multiPayers.length > 0
        ? multiPayers
        : [{ userId: String(quickExp.paidByUserId || myId), amount }];

    setQuickExpAdding(true);
    try {
      for (const chunk of expenseChunks) {
        const built = buildQuickSplitsForAmount(chunk.amount, amount);
        if (built.error) {
          Alert.alert("Split issue", built.error);
          return;
        }
        const desc =
          expenseChunks.length > 1
            ? `${baseDesc} (paid by ${postCreateMembers.find((m) => m.id === chunk.userId)?.shortName || "member"})`
            : baseDesc;
        await addExpenseAPI(postCreateGroup._id, {
          description: desc,
          amount: chunk.amount,
          paidByUserId: chunk.userId,
          splitMethod: built.method,
          splits: built.splits,
          category,
          ...(quickExp.date ? { date: new Date(quickExp.date).toISOString() } : {}),
        });
      }
      showLocalNotification({
        title: "Expense Added",
        body: `${baseDesc} · ${formatCurrency(amount, postCreateGroup.currency || "INR")}`,
        channelId: "groups",
      }).catch(() => {});
      try {
        const fresh = await getGroupByIdAPI(postCreateGroup._id);
        const g = fresh?.group || fresh?.data || fresh || postCreateGroup;
        const peopleCount =
          (quickExp.splitAmongUserIds?.length
            ? quickExp.splitAmongUserIds.length
            : (g.members || postCreateGroup.members || []).length) || 1;
        const currency = g.currency || postCreateGroup.currency || "INR";
        setPostCreateGroup(null);
        setShowQuickPaidBy(false);
        setPaidByStep("pick");
        setShowExpenseForSheet(false);
        setShowHowToSplit(false);
        setQuickExpDraft({ description: "", categoryKey: "" });
        setSplitDraft(emptySplitDraft());
        setPaidByDraft({ mode: "single", selectedId: "", amounts: {} });
    setQuickExp({
      amount: "",
      description: "",
      categoryKey: "",
      categoryEmoji: "",
      date: null,
      paidByUserId: "",
      paidByMode: "single",
      paidByAmounts: {},
      splitMethod: "equal",
      splitAmongUserIds: [],
      exactSplits: {},
      sharesSplits: {},
      percentageSplits: {},
    });
    setQuickReceiptScanning(false);
    setSelectedGroup(null);
    setExpenseSuccess({
      group: g,
      title: "Expense Added !",
      subtitle: `${formatCurrency(amount, currency)} between ${peopleCount} ${peopleCount === 1 ? "person" : "people"}`,
      footer: "All members notified",
    });
    fetchGroups();
      } catch {
        closePostCreateExpense();
        fetchGroups();
      }
    } catch (err) {
      Alert.alert("Could not add expense", getErrorMessage(err, "Something went wrong. Please try again."));
    } finally {
      setQuickExpAdding(false);
    }
  }, [
    postCreateGroup,
    quickExp,
    backendUser,
    postCreateMembers,
    buildQuickSplitsForAmount,
    closePostCreateExpense,
    fetchGroups,
  ]);

  const handleToggleFavorite = async (groupId) => {
    try {
      await toggleFavoriteAPI(groupId);
      fetchGroups();
    } catch {}
  };

  const joinGroup = useCallback(async (shareId) => {
    if (!shareId) {
      return Alert.alert("Invalid Invite", INVALID_TRICOUNT_SHARE_MESSAGE);
    }

    setJoining(true);
    try {
      const data = await joinGroupByShareAPI(shareId);
      const joined = data?.group || data?.data || data;
      if (!joined?._id) throw new Error("Group unavailable");
      setShowJoin(false);
      setJoinUrl("");
      resetJoinScanner();
      await fetchGroups();
      setSelectedGroup(joined);
    } catch (err) {
      Alert.alert("Failed to Join", getErrorMessage(err, "Invalid or expired invite link."));
    } finally { setJoining(false); }
  }, [fetchGroups, resetJoinScanner]);

  const handleQRScanned = useCallback(({ data }) => {
    if (scanLockRef.current || scanned || joining) return;

    scanLockRef.current = true;
    setScanned(true);

    const shareId = extractTricountShareId(data);
    if (!shareId) {
      Alert.alert("Invalid QR Code", INVALID_TRICOUNT_SHARE_MESSAGE);
      return;
    }

    joinGroup(shareId);
  }, [joinGroup, joining, scanned]);

  const handleUploadQR = async () => {
    if (!(await ensurePhotoLibraryAccess())) return Alert.alert("Permission needed", "Please allow photo access.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", allowsEditing: false, quality: 0.9 });
    if (result.canceled || !result.assets?.length) return;
    setJoining(true);
    try {
      const base64 = await FileSystem.readAsStringAsync(result.assets[0].uri, { encoding: FileSystem.EncodingType.Base64 });
      const res = await scanReceiptAPI(base64, result.assets[0].mimeType || "image/jpeg", "barcode");
      const barcodeValue = res?.data?.barcode;
      if (!barcodeValue) return Alert.alert("Not found", "No QR code detected in image.");

      const shareId = extractTricountShareId(barcodeValue);
      if (!shareId) {
        return Alert.alert("Invalid QR Code", INVALID_TRICOUNT_SHARE_MESSAGE);
      }

      await joinGroup(shareId);
    } catch {
      Alert.alert("Error", "Could not read QR code from image.");
    } finally { setJoining(false); }
  };

  const handleDeleteGroup = (groupId) => {
    Alert.alert("Delete Group", "Delete this group and all its data?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          await deleteGroupAPI(groupId);
          setGroups((prev) => prev.filter((g) => g._id !== groupId));
        } catch { Alert.alert("Error", "Failed to delete group"); }
      }}
    ]);
  };

  const handleArchiveGroup = async (group) => {
    const isArchived = group.isArchived;
    const action = isArchived ? "Unarchive" : "Archive";
    Alert.alert(`${action} Group`, `${action} "${group.name}"? ${isArchived ? "It will reappear in your active groups." : "You can unarchive it later."}`, [
      { text: "Cancel", style: "cancel" },
      { text: action, onPress: async () => {
        try {
          await toggleArchiveAPI(group._id);
          fetchGroups();
        } catch { Alert.alert("Error", `Failed to ${action.toLowerCase()} group`); }
      }}
    ]);
  };

  const handleShareGroup = async (group) => {
    if (!group?.shareId) {
      Alert.alert("Error", "This group cannot be shared right now.");
      return;
    }

    try {
      await shareTricountGroupInvite({
        title: group.name,
        groupName: group.name,
        shareId: group.shareId,
      });
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to share group"));
    }
  };

  const addMemberToForm = () => {
    const name = memberInput.trim();
    const email = memberEmailInput.trim();
    if (!name) return;
    if (newGroup.members.some((m) => m.name === name)) return;
    setNewGroup((prev) => ({ ...prev, members: [...prev.members, { name, email }] }));
    setMemberInput("");
    setMemberEmailInput("");
  };

  const trackedTotalsByCurrency = useMemo(
    () => sumTrackedByCurrency(groups.filter((g) => !g.isArchived)),
    [groups],
  );
  const trackedTotalsLabel = useMemo(
    () => formatTrackedTotals(trackedTotalsByCurrency),
    [trackedTotalsByCurrency],
  );

  useEffect(() => {
    if (!isSignedIn || !shareIdParam || handledShareIdRef.current === shareIdParam) {
      return;
    }

    handledShareIdRef.current = shareIdParam;

    (async () => {
      try {
        const data = await joinGroupByShareAPI(shareIdParam);
        const joinedGroup = data?.group || data?.data || data;

        if (!joinedGroup?._id) {
          throw new Error("Shared group is unavailable");
        }

        setSelectedGroup(joinedGroup);
        await fetchGroups();
      } catch (err) {
        Alert.alert(
          "Invite Error",
          getErrorMessage(err, "This split-bill invite is no longer available."),
        );
      }
    })();
  }, [fetchGroups, isSignedIn, shareIdParam]);

  const handleQuickReceiptConfirm = useCallback((scanned) => {
    if (!scanned) return;
    const chip = quickChipFromApiCategory(scanned.category);
    const parsedDate = parseReceiptDate(scanned.date);
    const description = String(scanned.description || "").trim();
    const amount = scanned.amount ? String(scanned.amount) : "";
    setQuickExp((prev) => ({
      ...prev,
      ...(amount ? { amount } : {}),
      ...(description ? { description } : {}),
      ...(chip.categoryKey
        ? { categoryKey: chip.categoryKey, categoryEmoji: chip.categoryEmoji }
        : {}),
      ...(parsedDate ? { date: parsedDate.toISOString() } : {}),
    }));
    if (description || chip.categoryKey) {
      setQuickExpDraft((prev) => ({
        ...prev,
        ...(description ? { description } : {}),
        ...(chip.categoryKey ? { categoryKey: chip.categoryKey } : {}),
      }));
    }
    if (
      scanned.currency &&
      EXPENSE_CURRENCY_OPTIONS.some((o) => o.code === String(scanned.currency).toUpperCase())
    ) {
      setPostCreateGroup((g) =>
        g ? { ...g, currency: String(scanned.currency).toUpperCase() } : g
      );
    }
    setShowReceiptScanner(false);
    setQuickReceiptScanning(false);
  }, []);

  const openQuickExpenseForGroup = useCallback((g) => {
    if (!g?._id) return;
    const myId = String(backendUser?._id || backendUser?.id || "");
    setQuickExp({
      amount: "",
      description: "",
      categoryKey: "",
      categoryEmoji: "",
      date: null,
      paidByUserId: myId,
      paidByMode: "single",
      paidByAmounts: {},
      splitMethod: "equal",
      splitAmongUserIds: [],
      exactSplits: {},
      sharesSplits: {},
      percentageSplits: {},
    });
    setQuickExpDraft({ description: "", categoryKey: "" });
    setQuickReceiptScanning(false);
    setSplitDraft(emptySplitDraft());
    setPaidByDraft({ mode: "single", selectedId: myId, amounts: {} });
    setPaidByStep("pick");
    setShowQuickPaidBy(false);
    setShowExpenseForSheet(false);
    setShowHowToSplit(false);
    setSelectedGroup(null);
    setPostCreateGroup(g);
  }, [backendUser]);

  if (expenseSuccess) {
    return (
      <View style={{ flex: 1, backgroundColor: SUCCESS_GREEN }}>
        <SplitSuccessOverlay
          visible
          mode="expense"
          title={expenseSuccess.title}
          subtitle={expenseSuccess.subtitle}
          footer={expenseSuccess.footer}
          onDone={() => {
            const g = expenseSuccess.group;
            setExpenseSuccess(null);
            if (g) setSelectedGroup(g);
          }}
        />
      </View>
    );
  }

  if (selectedGroup) {
    return (
      <View style={{ flex: 1, backgroundColor: CONTACTS_BG }}>
        <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
        <GroupDetail
          key={String(selectedGroup._id || selectedGroup.id || "group")}
          group={selectedGroup}
          onBack={() => { setSelectedGroup(null); fetchGroups(); }}
          currentUsername={backendUser?.username || backendUser?.email}
          backendUser={backendUser}
          onQuickAddExpense={openQuickExpenseForGroup}
          deviceContacts={deviceContacts}
          loadDeviceContacts={loadDeviceContacts}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: CONTACTS_BG }}>
    <SafeAreaView style={{ flex: 1, backgroundColor: CONTACTS_BG }} edges={["top"]}>
      {homeTab !== "history" ? (
        <LinearGradient
          pointerEvents="none"
          colors={["#0B6B82", "#0D4552", "#101F24", CONTACTS_BG]}
          locations={[0, 0.28, 0.58, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, height: 230 }}
        />
      ) : null}

      {homeTab === "history" ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 10,
            backgroundColor: CONTACTS_BG,
          }}
        >
          <TouchableOpacity
            onPress={() => setHomeTab("groups")}
            hitSlop={12}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6 }}
          >
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 28, lineHeight: 34 }} numberOfLines={1}>
            Recent History
              </Text>
            </View>
      ) : null}

      {/* Mid content */}
      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: CONTACTS_BG }}>
          <LottieView
            source={require("@/app/animations/coin.json")}
            autoPlay
            loop
            style={{ width: 140, height: 140 }}
          />
        </View>
      ) : homeTab === "history" ? (
        <FlatList
          data={homeHistorySections}
          keyExtractor={(section) => section.title}
          style={{ flex: 1, backgroundColor: CONTACTS_BG }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: listBottomPadding,
            flexGrow: homeHistorySections.length ? undefined : 1,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[ACCENT_BLUE]} tintColor={ACCENT_BLUE} />}
          ListEmptyComponent={
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingBottom: 40 }}>
              <Image source={EMPTY_HISTORY_IMG} style={{ width: 220, height: 200, marginBottom: 22 }} resizeMode="contain" />
              <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, textAlign: "center" }}>No history yet</Text>
              <Text style={{ color: "#8E8E93", fontFamily: FONT.body, fontSize: 14, textAlign: "center", marginTop: 10, lineHeight: 20 }}>
                Activity from your groups will show up here
          </Text>
        </View>
          }
          renderItem={({ item: section }) => (
            <View
              style={{
                backgroundColor: "#1C1C1E",
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingTop: 14,
                paddingBottom: 4,
                marginBottom: 14,
                overflow: "hidden",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800", marginBottom: 4 }}>{section.title}</Text>
              {section.data.map((row, index) => {
                const matched = findDeviceContact({ name: row.avatarName }, deviceContacts);
                const photoUri =
                  row.avatarName === "You"
                    ? backendUser?.profilePicture || null
                    : matched?.imageUri || null;
                return (
        <TouchableOpacity
                    key={row.id}
                    activeOpacity={0.75}
                    onPress={() => {
                      const g = groups.find((x) => String(x._id) === String(row.groupId));
                      if (g) setSelectedGroup(g);
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 12,
                      paddingVertical: 14,
                      borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                      borderTopColor: "#2C2C2E",
                    }}
                  >
                    <PersonAvatar name={row.avatarName} uri={photoUri} size={44} />
          <View style={{ flex: 1 }}>
                      <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 15, lineHeight: 20 }} numberOfLines={3}>
                        {row.title}
                      </Text>
                      {!!row.status && (
                        <Text style={{ color: row.statusColor, fontSize: 13, fontWeight: "700", marginTop: 4 }}>
                          {row.status}
                        </Text>
                      )}
                      {!!row.timeLabel && (
                        <Text style={{ color: "#8E8E93", fontSize: 12, marginTop: 4 }}>{row.timeLabel}</Text>
                      )}
          </View>
        </TouchableOpacity>
                );
              })}
      </View>
          )}
        />
      ) : (
        <FlatList
          data={filteredGroups}
          keyExtractor={(item) => item._id || item.id}
            style={{ flex: 1, backgroundColor: "transparent" }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: listBottomPadding, flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[ACCENT_BLUE]} tintColor={ACCENT_BLUE} />}
            ListHeaderComponent={
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 14, gap: 12 }}>
                  <TouchableOpacity
                    onPress={() => goBackTo(router, backTo, BACK_TO_HOME)}
                    style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}
                  >
                    <Ionicons name="arrow-back" size={20} color="#EFC18F" />
                  </TouchableOpacity>
                  <View>
                    <Text style={{ color: "#EFC18F", fontFamily: FONT.headingSemi, fontSize: 20 }}>Flash's</Text>
                    <Text style={{ color: "#EFC18F", fontFamily: FONT.heading, fontSize: 30, lineHeight: 34 }}>Bill Splitter</Text>
                  </View>
                </View>

                <View style={{ paddingBottom: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: "#1C1C1E", borderRadius: 14, paddingHorizontal: 14, height: 46, borderWidth: 1, borderColor: "#2C2C2E" }}>
                      <Ionicons name="search-outline" size={18} color="#8E8E93" style={{ marginRight: 10 }} />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search groups..."
                        placeholderTextColor="#636366"
                        style={{ flex: 1, color: "#fff", fontSize: 14 }}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                      />
                      {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery("")}>
                          <Ionicons name="close-circle" size={18} color="#636366" />
                        </TouchableOpacity>
                      )}
                    </View>
                    {archivedCount > 0 && (
                      <TouchableOpacity
                        onPress={() => setShowArchived((v) => !v)}
                        style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: showArchived ? ACCENT_BLUE : "#1C1C1E", borderWidth: 1, borderColor: showArchived ? ACCENT_BLUE : "#2C2C2E", alignItems: "center", justifyContent: "center" }}
                      >
                        <Ionicons name="archive-outline" size={20} color={showArchived ? "#fff" : "#8E8E93"} />
                      </TouchableOpacity>
                    )}
                  </View>
                  {showArchived && (
                    <Text style={{ color: ACCENT_BLUE, fontSize: 12, fontWeight: "600", marginTop: 6 }}>Showing archived groups ({archivedCount})</Text>
                  )}
                </View>

                {!showArchived && !debouncedQuery ? (
                  <View style={{ marginBottom: 8 }}>
                    <View
                      style={{
                        backgroundColor: "#1C1C1E",
                        borderRadius: 18,
                        overflow: "hidden",
                        marginBottom: 22,
                      }}
                    >
                      {homeBalanceSummary.multiCurrency ? (
                        <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 2 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignSelf: "flex-start",
                              backgroundColor: "#2C2C2E",
                              borderRadius: 10,
                              padding: 3,
                            }}
                          >
                            {homeBalanceSummary.currencies.map((code) => {
                              const active = homeBalanceView.currency === code;
                              return (
                                <TouchableOpacity
                                  key={code}
                                  onPress={() => setHomeBalanceCurrency(code)}
                                  activeOpacity={0.85}
                                  style={{
                                    paddingHorizontal: 12,
                                    paddingVertical: 6,
                                    borderRadius: 8,
                                    backgroundColor: active ? "#3A3A3C" : "transparent",
                                  }}
                                >
                                  <Text
                                    style={{
                                      color: active ? "#fff" : "#8E8E93",
                                      fontSize: 12,
                                      fontWeight: "700",
                                      letterSpacing: 0.3,
                                    }}
                                  >
                                    {code}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      ) : null}

                      <View style={{ flexDirection: "row", paddingHorizontal: 16, paddingTop: homeBalanceSummary.multiCurrency ? 12 : 18, paddingBottom: 16 }}>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => setHomeBalanceSheet("get")}
                          style={{ flex: 1, paddingRight: 10 }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
                            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#22C55E", alignItems: "center", justifyContent: "center" }}>
                              <Ionicons name="arrow-down" size={14} color="#fff" />
                            </View>
                            <Text style={{ color: "#A1A1AA", fontSize: 13, fontWeight: "500" }}>You will get</Text>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                            <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, lineHeight: 32 }} numberOfLines={1}>
                              {homeBalanceView.willGetLabel}
                            </Text>
                            <Ionicons name="chevron-down" size={16} color="#8E8E93" />
                          </View>
                        </TouchableOpacity>

                        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: "#3A3A3C", alignSelf: "stretch", marginVertical: 4 }} />

                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => setHomeBalanceSheet("pay")}
                          style={{ flex: 1, paddingLeft: 14 }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
                            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center" }}>
                              <Ionicons name="arrow-up" size={14} color="#fff" />
                            </View>
                            <Text style={{ color: "#A1A1AA", fontSize: 13, fontWeight: "500" }}>You need to pay</Text>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                            <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, lineHeight: 32 }} numberOfLines={1}>
                              {homeBalanceView.needPayLabel}
                            </Text>
                            <Ionicons name="chevron-down" size={16} color="#8E8E93" />
                          </View>
                        </TouchableOpacity>
                      </View>

                      <View style={{ backgroundColor: "#161618", paddingVertical: 12, paddingHorizontal: 12, alignItems: "center" }}>
                        <Text style={{ color: "#8E8E93", fontSize: 13, textAlign: "center" }}>
                          {homeBalanceView.overallText}
                        </Text>
                      </View>
                    </View>

                    <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 26, marginBottom: 14 }}>
                      Your Groups
                    </Text>
                  </View>
                ) : (
                  <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 26, marginBottom: 14, marginTop: 4 }}>
                    {showArchived ? "Archived" : "Your Groups"}
                  </Text>
                )}
              </View>
            }
          ListEmptyComponent={
            !showArchived && !debouncedQuery ? (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 40 }}>
                <Image source={EMPTY_GROUPS_IMG} style={{ width: 200, height: 200, marginBottom: 16 }} resizeMode="contain" />
                <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, textAlign: "center" }}>No groups yet</Text>
                <Text style={{ color: "#fff", fontFamily: FONT.body, fontSize: 14, textAlign: "center", marginTop: 10, lineHeight: 20, opacity: 0.92 }}>
                  Create a group to start splitting bills with friends
                </Text>
                <TouchableOpacity
                  onPress={openCreateGroupModal}
                  activeOpacity={0.85}
                  style={{
                    marginTop: 24,
                    backgroundColor: ACCENT_BLUE,
                    paddingHorizontal: 28,
                    paddingVertical: 14,
                    borderRadius: 28,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Ionicons name="add" size={20} color="#fff" />
                  <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Create Group</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ alignItems: "center", paddingVertical: 60 }}>
                <Ionicons name="search-outline" size={56} color="#3A3A3C" />
                <Text style={{ color: "#8E8E93", fontSize: 16, fontFamily: FONT.headingSemi, marginTop: 12 }}>
                  {debouncedQuery ? `No results for "${debouncedQuery}"` : "No archived groups"}
                </Text>
              </View>
            )
          }
          renderItem={({ item: g }) => {
              const color = CATEGORY_COLORS[g.category] || contactAvatarColor(g.name || g._id);
              const subtitle = groupListSubtitle(g);
            return (
                <TouchableOpacity
                  onPress={() => setSelectedGroup(g)}
                  onLongPress={() => {
                    if (String(g.createdBy) === String(backendUser?._id || backendUser?.id)) {
                      Alert.alert(g.name, undefined, [
                        { text: g.isArchived ? "Unarchive" : "Archive", onPress: () => handleArchiveGroup(g) },
                        { text: "Delete", style: "destructive", onPress: () => handleDeleteGroup(g._id) },
                        { text: "Cancel", style: "cancel" },
                      ]);
                    }
                  }}
                  activeOpacity={0.85}
                  style={{
                    backgroundColor: "#1C1C1E",
                    borderRadius: 16,
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    marginBottom: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 24,
                      backgroundColor: color,
                      alignItems: "center",
                      justifyContent: "center",
                    overflow: "hidden",
                  }}
                >
                    <Image
                      source={{
                        uri: `https://api.dicebear.com/9.x/shapes/png?seed=${encodeURIComponent(g.name || g._id || "group")}&size=96`,
                      }}
                      style={{ width: 48, height: 48 }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 3 }} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#fff" />
                </TouchableOpacity>
              );
            }}
          />
      )}

      {/* Bottom navbar — Groups / New / History */}
      {!showCreate && !showJoin ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: NAV_BAR_BG,
            paddingTop: 10,
            paddingBottom: Math.max(insets.bottom, 10),
            paddingHorizontal: 28,
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: "#1F1F1F",
            zIndex: 20,
          }}
        >
                      <TouchableOpacity
            onPress={() => setHomeTab("groups")}
            style={{ alignItems: "center", width: 72 }}
            activeOpacity={0.8}
          >
            <View
              style={{
                width: 56,
                height: 36,
                borderRadius: 18,
                backgroundColor: homeTab === "groups" ? NAV_PILL : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="people-outline" size={22} color="#fff" />
            </View>
            <Text style={{ color: "#fff", fontSize: 12, fontFamily: FONT.bodyMedium, marginTop: 4 }}>Groups</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
            onPress={() => {
              setHomeTab("groups");
              openCreateGroupModal();
            }}
            style={{ alignItems: "center", width: 72, marginTop: -28 }}
            activeOpacity={0.85}
          >
            <View
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                backgroundColor: ACCENT_BLUE,
                alignItems: "center",
                justifyContent: "center",
                shadowColor: ACCENT_BLUE,
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.35,
                shadowRadius: 8,
                elevation: 8,
              }}
            >
              <Ionicons name="add" size={30} color="#fff" />
                    </View>
            <Text style={{ color: ACCENT_BLUE, fontSize: 12, fontFamily: FONT.bodyMedium, marginTop: 4 }}>New</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setHomeTab("history")}
            style={{ alignItems: "center", width: 72 }}
            activeOpacity={0.8}
          >
            <View
              style={{
                width: 56,
                height: 36,
                borderRadius: 18,
                backgroundColor: homeTab === "history" ? NAV_PILL : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="stats-chart-outline" size={22} color="#fff" />
                      </View>
            <Text style={{ color: "#fff", fontSize: 12, fontFamily: FONT.bodyMedium, marginTop: 4 }}>History</Text>
          </TouchableOpacity>
                    </View>
      ) : null}

      {/* Home balance breakdown — You will get / You need to pay */}
      <Modal
        visible={homeBalanceSheet === "get" || homeBalanceSheet === "pay"}
        transparent
        animationType="slide"
        hardwareAccelerated
        onRequestClose={() => setHomeBalanceSheet(null)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setHomeBalanceSheet(null)} />
          <View
            style={{
              backgroundColor: "#1C1C1E",
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              paddingHorizontal: 16,
              paddingTop: 18,
              paddingBottom: Math.max(insets.bottom, 16),
              maxHeight: "78%",
            }}
          >
            {(() => {
              const isGet = homeBalanceSheet === "get";
              const code = homeBalanceView.currency;
              const rows = (isGet ? homeGetRows : homePayRows).filter(
                (row) => (row.currency || "INR") === code
              );
              const title = isGet
                ? `You will get ${homeBalanceView.willGetLabel}`
                : `You need to pay ${homeBalanceView.needPayLabel}`;
              return (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 16, paddingHorizontal: 4 }}>
                    <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 22 }} numberOfLines={1}>
                      {title}
                      </Text>
                    <TouchableOpacity
                      onPress={() => setHomeBalanceSheet(null)}
                      hitSlop={10}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: "#2C2C2E",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Ionicons name="close" size={16} color="#9CA3AF" />
                    </TouchableOpacity>
                    </View>

                  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
                    {rows.length === 0 ? (
                      <View style={{ paddingVertical: 36, alignItems: "center" }}>
                        <Text style={{ color: "#8E8E93", fontSize: 15, fontWeight: "600" }}>
                          {isGet ? "Nothing to receive right now" : "Nothing to pay right now"}
                        </Text>
                      </View>
                    ) : (
                      rows.map((row) => {
                        const photoUri = resolvePersonPhotoUri({
                          person: { name: row.name, userId: row.userId },
                          contacts: deviceContacts,
                          selfId: String(backendUser?._id || backendUser?.id || ""),
                          backendUser,
                        });
                        const settling = homeSettlingKey === row.key;
                        return (
                          <View
                            key={row.key}
                            style={{
                              backgroundColor: "#2C2C2E",
                              borderRadius: 16,
                              paddingHorizontal: 14,
                              paddingVertical: 14,
                              marginBottom: 12,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                              <PersonAvatar name={row.name} uri={photoUri} size={44} />
                              <View style={{ flex: 1 }}>
                                <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }} numberOfLines={1}>
                                  {row.name}
                      </Text>
                                {isGet ? (
                                  <Text style={{ color: "#A1A1AA", fontSize: 13, marginTop: 3, fontWeight: "500" }} numberOfLines={2}>
                                    Will pay you{" "}
                                    <Text style={{ color: "#22C55E", fontWeight: "700" }}>
                                      {formatCurrency(row.amount, row.currency)}
                                    </Text>
                                    {` from ${row.groupName}`}
                                  </Text>
                                ) : (
                                  <Text style={{ color: "#A1A1AA", fontSize: 13, marginTop: 3, fontWeight: "500" }} numberOfLines={2}>
                                    You will pay{" "}
                                    <Text style={{ color: "#EF4444", fontWeight: "700" }}>
                                      {formatCurrency(row.amount, row.currency)}
                                    </Text>
                                    {` in ${row.groupName}`}
                                  </Text>
                                )}
                              </View>
                    </View>

                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, paddingLeft: 56 }}>
                              {isGet ? (
                                <>
                                  <TouchableOpacity
                                    onPress={() => handleHomeMarkReceived(row)}
                                    disabled={settling}
                                    hitSlop={6}
                                  >
                                    {settling ? (
                                      <ActivityIndicator size="small" color="#fff" />
                                    ) : (
                                      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Mark as Received</Text>
                                    )}
                                  </TouchableOpacity>
                                  <Text style={{ color: "#636366", fontSize: 13 }}>•</Text>
                                  <TouchableOpacity onPress={() => handleHomeSendReminder(row)} hitSlop={6}>
                                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Send Reminder</Text>
                                  </TouchableOpacity>
                                </>
                              ) : (
                                <TouchableOpacity
                                  onPress={() => handleHomeSettlePay(row)}
                                  disabled={settling}
                                  hitSlop={6}
                                >
                                  {settling ? (
                                    <ActivityIndicator size="small" color="#fff" />
                                  ) : (
                                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Settle Up</Text>
                                  )}
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        );
                      })
                    )}
                  </ScrollView>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* Create Group Modal — step 1 contacts (Paytm-style), step 2 details */}
      <Modal visible={showCreate} animationType="slide" transparent hardwareAccelerated onRequestClose={closeCreateGroupModal}>
        {createStep === "contacts" ? (
          <View style={{ flex: 1, backgroundColor: CONTACTS_BG, paddingTop: insets.top, paddingBottom: createModalKeyboardInset }}>
            {/* Top brand row */}
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8 }}>
              <TouchableOpacity
                onPress={closeCreateGroupModal}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
                hitSlop={8}
              >
                <Ionicons name="arrow-back" size={22} color="#fff" />
              </TouchableOpacity>
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={{ color: "#EFC18F", fontFamily: FONT.headingSemi, fontSize: 16 }}>{"Flash's"}</Text>
                <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 18, marginTop: -2 }}>Bill Splitter</Text>
              </View>
              <View style={{ width: 40 }} />
            </View>

            <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <Text style={{ flex: 1, color: "#fff", fontSize: 22, fontFamily: FONT.heading, lineHeight: 28 }}>
                Add Expense to existing group or create a new group
              </Text>
              <TouchableOpacity onPress={closeCreateGroupModal} hitSlop={10} style={{ marginTop: 4 }}>
                <Ionicons name="close" size={22} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#1C1C1E", borderRadius: 14, paddingHorizontal: 14, height: 48 }}>
                <Ionicons name="search-outline" size={18} color="#8E8E93" style={{ marginRight: 10 }} />
                <TextInput
                  value={contactSearch}
                  onChangeText={setContactSearch}
                  placeholder="Search groups or people"
                  placeholderTextColor="#8E8E93"
                  style={{ flex: 1, color: "#fff", fontSize: 15, paddingVertical: 10 }}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={{ flex: 1 }}>
              {contactsLoading ? (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                  <ActivityIndicator size="large" color={ACCENT_VIOLET} />
                  <Text style={{ color: "#9CA3AF", fontSize: 14, marginTop: 12 }}>Loading your contacts…</Text>
                </View>
              ) : contactsDenied || contactsError ? (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 }}>
                  <Ionicons name="people-outline" size={52} color="#6B7280" />
                  <Text style={{ color: "#fff", fontSize: 18, fontFamily: FONT.heading, marginTop: 14, textAlign: "center" }}>
                    Allow contacts access
                  </Text>
                  <Text style={{ color: "#9CA3AF", fontSize: 13, marginTop: 8, textAlign: "center", lineHeight: 19 }}>
                    {contactsError || "Tap below to allow contacts here. We’ll show the system permission prompt — no Settings needed."}
                  </Text>
                  <TouchableOpacity
                    onPress={handleAllowContacts}
                    disabled={contactsLoading}
                            style={{
                      marginTop: 22,
                      backgroundColor: ACCENT_VIOLET,
                      borderRadius: 28,
                      paddingHorizontal: 28,
                      paddingVertical: 14,
                      minWidth: 180,
                      alignItems: "center",
                      opacity: contactsLoading ? 0.7 : 1,
                    }}
                  >
                    {contactsLoading ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Allow Contacts</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{ flex: 1, paddingHorizontal: 12 }}>
                  {/* Selected people tray */}
                  {newGroup.members.length > 0 && (
                    <View
                      style={{
                        backgroundColor: "#1C1C1E",
                        borderRadius: 16,
                        paddingHorizontal: 14,
                        paddingTop: 12,
                        paddingBottom: 14,
                        marginBottom: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                        <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 15 }}>
                          {newGroup.members.length} {newGroup.members.length === 1 ? "person" : "people"} selected
                        </Text>
                        <TouchableOpacity
                          onPress={() => setNewGroup((prev) => ({ ...prev, members: [] }))}
                          hitSlop={8}
                        >
                          <Text style={{ color: ACCENT_BLUE, fontFamily: FONT.headingSemi, fontSize: 14 }}>Remove all</Text>
                        </TouchableOpacity>
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 8 }}>
                        {newGroup.members.map((m) => {
                          const key = m.contactId || `${m.name}-${m.email || m.phone || ""}`;
                          return (
                            <View key={key} style={{ alignItems: "center", width: 64 }}>
                              <View style={{ position: "relative", marginBottom: 6 }}>
                                <PersonAvatar
                                  name={m.name}
                                  uri={m.imageUri || resolvePersonPhotoUri({ person: m, contacts: deviceContacts })}
                                  size={52}
                                />
                                <TouchableOpacity
                                  onPress={() =>
                                    setNewGroup((prev) => ({
                                      ...prev,
                                      members: prev.members.filter(
                                        (x) => !(x.contactId && x.contactId === m.contactId) && x !== m
                                      ),
                                    }))
                                  }
                                  style={{
                                    position: "absolute",
                                    top: -2,
                                    right: -2,
                                    width: 20,
                                    height: 20,
                                    borderRadius: 10,
                                    backgroundColor: "#3A3A3C",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    borderWidth: 2,
                                    borderColor: "#1C1C1E",
                                  }}
                                >
                                  <Ionicons name="close" size={12} color="#fff" />
                                </TouchableOpacity>
                              </View>
                              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "600", textAlign: "center" }} numberOfLines={1}>
                                {m.name}
                              </Text>
                            </View>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}

                  {/* Contacts list card */}
                  <View style={{ flex: 1, backgroundColor: "#1C1C1E", borderRadius: 16, overflow: "hidden", marginBottom: 4 }}>
                    <FlatList
                      data={filteredDeviceContacts}
                      keyExtractor={(item) => item.id}
                      keyboardShouldPersistTaps="handled"
                      contentContainerStyle={{ paddingBottom: 110, paddingTop: 4 }}
                      ListHeaderComponent={
                        <View>
                          {filteredGroupsForPicker.length > 0 && contactSearch.trim().length > 0 && (
                            <View style={{ marginBottom: 4 }}>
                              <Text style={{ color: "#fff", fontSize: 15, fontFamily: FONT.headingSemi, paddingHorizontal: 14, paddingBottom: 6, paddingTop: 8 }}>
                                Groups
                              </Text>
                              {filteredGroupsForPicker.map((g) => (
                                <TouchableOpacity
                                  key={g._id || g.id}
                                  onPress={() => {
                                    closeCreateGroupModal();
                                    setSelectedGroup(g);
                                  }}
                                  style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, gap: 12 }}
                                >
                                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#2C2C2E", alignItems: "center", justifyContent: "center" }}>
                                    <Ionicons name="people" size={20} color={ACCENT_BLUE} />
                                  </View>
                                  <Text style={{ color: "#fff", fontSize: 16, fontWeight: "600", flex: 1 }} numberOfLines={1}>{g.name}</Text>
                                  <Ionicons name="chevron-forward" size={18} color="#6B7280" />
                                </TouchableOpacity>
                              ))}
                          </View>
                        )}
                          <Text style={{ color: "#fff", fontSize: 15, fontFamily: FONT.headingSemi, paddingHorizontal: 14, paddingBottom: 4, paddingTop: 10 }}>
                            Select contacts to create new group
                          </Text>
                        </View>
                      }
                      ListEmptyComponent={
                        <Text style={{ color: "#6B7280", fontSize: 13, padding: 24, textAlign: "center" }}>
                          {contactSearch.trim() ? "No contacts match your search" : "No contacts found on this device"}
                        </Text>
                      }
                      renderItem={({ item: contact }) => {
                        const selected = isContactSelected(contact);
                        return (
                        <TouchableOpacity
                            onPress={() => toggleContactMember(contact)}
                            activeOpacity={0.7}
                          style={{
                              flexDirection: "row",
                              alignItems: "center",
                              paddingHorizontal: 14,
                              paddingVertical: 12,
                              gap: 14,
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: "#2C2C2E",
                            }}
                          >
                            <PersonAvatar name={contact.name} uri={contact.imageUri} size={44} />
                            <View style={{ flex: 1 }}>
                              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "600" }} numberOfLines={1}>{contact.name}</Text>
                              <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                                {contact.phone || contact.email || "No phone"}
                              </Text>
                            </View>
                            <View
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 12,
                                borderWidth: 2,
                                borderColor: selected ? ACCENT_BLUE : "#5C5C5C",
                                backgroundColor: selected ? ACCENT_BLUE : "transparent",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              {selected ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                            </View>
                        </TouchableOpacity>
                        );
                      }}
                    />
                      </View>
                </View>
              )}
            </View>

            {!contactsDenied && !contactsError && !contactsLoading && (
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: createModalKeyboardInset,
                  paddingHorizontal: 16,
                  paddingTop: 12,
                  paddingBottom: createModalKeyboardInset > 0 ? 10 : Math.max(insets.bottom, 14),
                  backgroundColor: CONTACTS_BG,
                }}
              >
                <TouchableOpacity
                  onPress={() => setCreateStep("details")}
                  style={{
                    backgroundColor: newGroup.members.length ? ACCENT_BLUE : "#1C1C1E",
                    borderRadius: 28,
                    paddingVertical: 15,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>
                    {newGroup.members.length ? "Continue" : "Skip & create group"}
                      </Text>
                </TouchableOpacity>
                    </View>
            )}
                  </View>
        ) : (
          <View style={{ flex: 1, backgroundColor: CONTACTS_BG, paddingTop: insets.top, paddingBottom: createModalKeyboardInset }}>
            {/* Header */}
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 8 }}>
              <TouchableOpacity
                onPress={() => setCreateStep("contacts")}
                style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                hitSlop={8}
              >
                <Ionicons name="arrow-back" size={22} color="#fff" />
                </TouchableOpacity>
              <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 28, marginLeft: 4 }}>
                Group Details
              </Text>
              </View>

            <ScrollView
              ref={createGroupScrollRef}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
            >
              {/* Group name row */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: "#1C1C1E",
                  borderRadius: 16,
                  padding: 12,
                  gap: 12,
                  marginTop: 8,
                  marginBottom: 18,
                }}
              >
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    backgroundColor: "#E8D5B7",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="sparkles" size={22} color="#F97316" />
                </View>
                <TextInput
                  value={newGroup.name}
                  onChangeText={(v) => setNewGroup({ ...newGroup, name: v })}
                  placeholder="Group Name"
                  placeholderTextColor="#8E8E93"
                  style={{
                    flex: 1,
                    color: "#fff",
                    fontSize: 16,
                    fontWeight: "600",
                    backgroundColor: "#121214",
                    borderWidth: 1.5,
                    borderColor: ACCENT_BLUE,
                    borderRadius: 10,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                  }}
                  autoFocus
                  returnKeyType="done"
                />
              </View>

              <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16, marginBottom: 10 }}>
                Currency
              </Text>
              <View style={{ flexDirection: "row", gap: 10, marginBottom: 18 }}>
                {EXPENSE_CURRENCY_OPTIONS.map((opt) => {
                  const selected = (newGroup.currency || "INR") === opt.code;
                  return (
        <TouchableOpacity
                      key={opt.code}
                      onPress={() => setNewGroup((prev) => ({ ...prev, currency: opt.code }))}
                      activeOpacity={0.85}
                      style={{
                        flex: 1,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        backgroundColor: selected ? ACCENT_BLUE : "#1C1C1E",
                        borderRadius: 14,
                        paddingVertical: 14,
                        borderWidth: 1,
                        borderColor: selected ? ACCENT_BLUE : "#2C2C2E",
                      }}
                    >
                      <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 22 }}>{opt.symbol}</Text>
                      <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 15 }}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Members */}
              <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16, marginBottom: 10 }}>
                {newGroup.members.length} {newGroup.members.length === 1 ? "member" : "members"} selected
              </Text>
              <View
                style={{
                  backgroundColor: "#1C1C1E",
                  borderRadius: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 16,
                }}
              >
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingRight: 8 }}>
                  {newGroup.members.map((m) => {
                    const key = m.contactId || `${m.name}-${m.email || m.phone || ""}`;
                    return (
                      <View key={key} style={{ alignItems: "center", width: 68 }}>
                        <View style={{ position: "relative", marginBottom: 6 }}>
                          <PersonAvatar
                            name={m.name}
                            uri={m.imageUri || resolvePersonPhotoUri({ person: m, contacts: deviceContacts })}
                            size={56}
                          />
                          <TouchableOpacity
                            onPress={() =>
                              setNewGroup((prev) => ({
                                ...prev,
                                members: prev.members.filter(
                                  (x) => !(x.contactId && x.contactId === m.contactId) && x !== m
                                ),
                              }))
                            }
          style={{
            position: "absolute",
                              top: -2,
                              right: -2,
                              width: 20,
                              height: 20,
                              borderRadius: 10,
                              backgroundColor: "#3A3A3C",
                              alignItems: "center",
                              justifyContent: "center",
                              borderWidth: 2,
                              borderColor: "#1C1C1E",
                            }}
                          >
                            <Ionicons name="close" size={12} color="#fff" />
                          </TouchableOpacity>
                        </View>
                        <Text style={{ color: "#fff", fontSize: 11, fontWeight: "600", textAlign: "center" }} numberOfLines={1}>
                          {m.name}
                        </Text>
                      </View>
                    );
                  })}

                  <TouchableOpacity
                    onPress={() => setCreateStep("contacts")}
                    style={{ alignItems: "center", width: 68 }}
                    activeOpacity={0.8}
                  >
                    <View
                      style={{
            width: 56,
            height: 56,
            borderRadius: 28,
                        borderWidth: 1.5,
                        borderColor: "#8E8E93",
                        borderStyle: "dashed",
            alignItems: "center",
            justifyContent: "center",
                        marginBottom: 6,
                      }}
                    >
                      <Ionicons name="add" size={26} color="#fff" />
                    </View>
                    <Text style={{ color: "#fff", fontSize: 11, fontWeight: "600", textAlign: "center" }}>
                      Add Member
                    </Text>
        </TouchableOpacity>
                </ScrollView>
              </View>
            </ScrollView>

            {/* Create Group CTA — sits directly above the keyboard */}
          <View
            style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: createModalKeyboardInset,
                paddingHorizontal: 16,
                paddingTop: 12,
                paddingBottom: createModalKeyboardInset > 0 ? 10 : Math.max(insets.bottom, 14),
                backgroundColor: CONTACTS_BG,
              }}
            >
              <TouchableOpacity
                onPress={handleCreate}
                disabled={creating || !newGroup.name.trim()}
                style={{
                  backgroundColor: newGroup.name.trim() ? ACCENT_BLUE : "#3A3A3C",
                  borderRadius: 28,
                  paddingVertical: 15,
                  alignItems: "center",
                  opacity: creating ? 0.7 : 1,
                }}
              >
                {creating ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Create Group</Text>
                )}
                </TouchableOpacity>
              </View>
            </View>
        )}
      </Modal>

      {/* ── Post-create: Enter Amount to split ── */}
      <Modal
        visible={!!postCreateGroup}
        animationType="slide"
        transparent={false}
        hardwareAccelerated
        onRequestClose={closePostCreateExpense}
      >
        <View style={{ flex: 1, backgroundColor: CONTACTS_BG, paddingTop: insets.top }}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 4 }}>
            <TouchableOpacity
              onPress={closePostCreateExpense}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
          </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: 140 + postCreateKeyboardInset,
              alignItems: "center",
            }}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                backgroundColor: "#E8D5B7",
                alignItems: "center",
                justifyContent: "center",
                marginTop: 4,
                marginBottom: 12,
              }}
            >
              <Ionicons name="sparkles" size={28} color="#F97316" />
            </View>
            <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 28, textAlign: "center" }} numberOfLines={2}>
              {postCreateGroup?.name || "Group"}
            </Text>
            <Text style={{ color: "#8E8E93", fontFamily: FONT.headingSemi, fontSize: 14, marginTop: 6, marginBottom: 14 }}>
              Enter Amount to split
            </Text>

            <TouchableOpacity
              onPress={() => setShowReceiptScanner(true)}
              activeOpacity={0.85}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                alignSelf: "center",
                backgroundColor: "rgba(0,186,242,0.12)",
                borderWidth: 1,
                borderColor: ACCENT_BLUE,
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderRadius: 24,
                marginBottom: 18,
              }}
            >
              <Ionicons name="scan-outline" size={18} color={ACCENT_BLUE} />
              <Text style={{ color: ACCENT_BLUE, fontFamily: FONT.headingSemi, fontSize: 14 }}>
                Scan Receipt
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: "row", gap: 8, marginBottom: 18 }}>
              {EXPENSE_CURRENCY_OPTIONS.map((opt) => {
                const selected = (postCreateGroup?.currency || "INR") === opt.code;
                return (
                  <TouchableOpacity
                    key={opt.code}
                    onPress={() => setPostCreateCurrency(opt.code)}
                    activeOpacity={0.85}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 20,
                      backgroundColor: selected ? ACCENT_BLUE : "#1C1C1E",
                      borderWidth: 1,
                      borderColor: selected ? ACCENT_BLUE : "#2C2C2E",
                    }}
                  >
                    <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 16 }}>{opt.symbol}</Text>
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>{opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: quickExp.date ? 8 : 18 }}>
              <Text style={{ color: quickExp.amount ? "#fff" : "#4B5563", fontFamily: FONT.heading, fontSize: 48 }}>
                {currencySymbol(postCreateGroup?.currency || "INR")}
              </Text>
              <TextInput
                value={quickExp.amount}
                onChangeText={(v) => setQuickExp((p) => ({ ...p, amount: v.replace(/[^0-9.]/g, "") }))}
                placeholder="0"
                placeholderTextColor="#4B5563"
                keyboardType="decimal-pad"
                style={{
                  color: "#fff",
                  fontFamily: FONT.heading,
                  fontSize: 48,
                  minWidth: 80,
                  textAlign: "left",
                  padding: 0,
                }}
                autoFocus={!quickReceiptScanning}
              />
            </View>
            {!!quickExp.date && (
              <Text style={{ color: "#8E8E93", fontSize: 13, marginBottom: 18, textAlign: "center" }}>
                Receipt date · {new Date(quickExp.date).toLocaleDateString()}
              </Text>
            )}

            <TouchableOpacity
              onPress={openExpenseForSheet}
              activeOpacity={0.85}
              style={{
                alignSelf: "center",
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderWidth: 1.5,
                borderColor: "#5C5C5C",
                borderStyle: "dashed",
                borderRadius: 28,
                paddingHorizontal: 18,
                paddingVertical: 12,
                marginBottom: 28,
                maxWidth: "92%",
              }}
            >
              {quickExp.categoryEmoji ? (
                <Text style={{ fontSize: 16 }}>{quickExp.categoryEmoji}</Text>
              ) : null}
              <Text
                style={{
                  color: quickExp.description ? "#fff" : "#8E8E93",
                  fontSize: 15,
                  fontWeight: quickExp.description ? "600" : "400",
                }}
                numberOfLines={1}
              >
                {quickExp.description || "What is this expense for?"}
              </Text>
                    </TouchableOpacity>

            <View style={{ flexDirection: "row", alignSelf: "stretch", gap: 16, marginBottom: 20 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: "#8E8E93", fontSize: 12, fontFamily: FONT.headingSemi, marginBottom: 8 }}>Paid By</Text>
                <TouchableOpacity
                  onPress={openWhoPaidSheet}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderWidth: 1,
                    borderColor: "#3A3A3C",
                    borderRadius: 24,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                  }}
                >
                  {quickExp.paidByMode === "multiple" ? (
                    <View style={{ flexDirection: "row", width: 36, height: 28, alignItems: "center" }}>
                      {postCreateMembers.slice(0, 3).map((m, i) => (
                        <PersonAvatar
                          key={m.id}
                          name={m.shortName || m.name}
                          uri={resolvePersonPhotoUri({
                            person: m.raw || m,
                            contacts: deviceContacts,
                            selfId: String(backendUser?._id || backendUser?.id || ""),
                            backendUser,
                          })}
                          size={24}
                          borderWidth={1.5}
                          borderColor={CONTACTS_BG}
                          style={{ marginLeft: i === 0 ? 0 : -8, zIndex: 3 - i }}
                          textStyle={{ fontSize: 9 }}
                        />
                      ))}
                    </View>
                  ) : (
                    (() => {
                      const myId = String(backendUser?._id || backendUser?.id || "");
                      const paidId = String(quickExp.paidByUserId || myId);
                      const mem = postCreateMembers.find((m) => m.id === paidId);
                      return (
                        <PersonAvatar
                          name={mem?.shortName || backendUser?.fullname || "You"}
                          uri={resolvePersonPhotoUri({
                            person: mem?.raw || mem || backendUser,
                            contacts: deviceContacts,
                            selfId: myId,
                            backendUser,
                          })}
                          size={28}
                        />
                      );
                    })()
                  )}
                  <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                    {(() => {
                      if (quickExp.paidByMode === "multiple") return "Multiple";
                      const myId = String(backendUser?._id || backendUser?.id || "");
                      const paidId = String(quickExp.paidByUserId || myId);
                      if (paidId && paidId === myId) return "You";
                      return postCreateMembers.find((m) => m.id === paidId)?.shortName || "You";
                    })()}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color="#8E8E93" />
                </TouchableOpacity>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={{ color: "#8E8E93", fontSize: 12, fontFamily: FONT.headingSemi, marginBottom: 8 }}>Split</Text>
                <TouchableOpacity
                  onPress={openHowToSplit}
                  activeOpacity={0.85}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderWidth: 1,
                    borderColor: "#3A3A3C",
                    borderRadius: 24,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                  }}
                >
                  <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                    {SPLIT_METHOD_LABELS[quickExp.splitMethod] || "Equally"}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color="#8E8E93" />
                </TouchableOpacity>
              </View>
                </View>
              </ScrollView>

          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: postCreateKeyboardInset,
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: postCreateKeyboardInset > 0 ? 10 : Math.max(insets.bottom, 16),
              backgroundColor: CONTACTS_BG,
              alignItems: "center",
            }}
          >
            <TouchableOpacity
              onPress={handleQuickAddExpense}
              disabled={quickExpAdding}
              style={{
                alignSelf: "stretch",
                backgroundColor: ACCENT_BLUE,
                borderRadius: 28,
                paddingVertical: 15,
                alignItems: "center",
                opacity: quickExpAdding ? 0.7 : 1,
              }}
            >
              {quickExpAdding ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Add Expense</Text>
              )}
                    </TouchableOpacity>
            <TouchableOpacity onPress={closePostCreateExpense} style={{ marginTop: 14, paddingVertical: 4 }}>
              <Text style={{ color: ACCENT_BLUE, fontFamily: FONT.headingSemi, fontSize: 14 }}>{"I'll add it later"}</Text>
            </TouchableOpacity>
          </View>

          {/* Who Paid? sheet */}
          <Modal
            visible={showQuickPaidBy}
            transparent
            animationType="slide"
            hardwareAccelerated
            onRequestClose={() => {
              if (paidByStep === "multiple" && paidByDraft.mode !== "multiple") {
                setPaidByStep("pick");
                Keyboard.dismiss();
                return;
              }
              setShowQuickPaidBy(false);
              setPaidByStep("pick");
              Keyboard.dismiss();
            }}
          >
            <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}>
              <Pressable
                style={StyleSheet.absoluteFillObject}
                onPress={() => {
                  setShowQuickPaidBy(false);
                  setPaidByStep("pick");
                  Keyboard.dismiss();
                }}
              />
              <View
                style={{
                  backgroundColor: "#1C1C1E",
                  borderTopLeftRadius: 22,
                  borderTopRightRadius: 22,
                  paddingTop: 14,
                  paddingBottom: paidByKeyboardInset,
                  maxHeight: "78%",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, marginBottom: 8 }}>
                  {paidByStep === "multiple" ? (
                    <TouchableOpacity
                      onPress={() => {
                        setPaidByStep("pick");
                        setPaidByDraft((p) => ({ ...p, mode: "single" }));
                        Keyboard.dismiss();
                      }}
                      hitSlop={10}
                      style={{ marginRight: 8 }}
                    >
                      <Ionicons name="arrow-back" size={22} color="#fff" />
                    </TouchableOpacity>
                  ) : null}
                  <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 22 }}>Who Paid?</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setShowQuickPaidBy(false);
                      setPaidByStep("pick");
                      Keyboard.dismiss();
                    }}
                    hitSlop={10}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      backgroundColor: "#2C2C2E",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="close" size={16} color="#9CA3AF" />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingBottom: 12 }}
                >
                  {paidByStep === "pick" ? (
                    <>
                      {(postCreateMembers.length ? postCreateMembers : []).map((m) => {
                        const selected =
                          paidByDraft.mode === "single" && paidByDraft.selectedId === m.id;
                        return (
                          <TouchableOpacity
                            key={m.id}
                            onPress={() =>
                              setPaidByDraft((p) => ({
                                ...p,
                                mode: "single",
                                selectedId: m.id,
                              }))
                            }
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              paddingHorizontal: 18,
                              paddingVertical: 14,
                              gap: 12,
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: "#2C2C2E",
                            }}
                          >
                            <PersonAvatar
                              name={m.shortName || m.name}
                              uri={resolvePersonPhotoUri({
                                person: m.raw || m,
                                contacts: deviceContacts,
                                selfId: String(backendUser?._id || backendUser?.id || ""),
                                backendUser,
                              })}
                              size={42}
                            />
                            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                              {m.name}
                            </Text>
                            <Ionicons
                              name={selected ? "checkmark-circle" : "ellipse-outline"}
                              size={24}
                              color={selected ? ACCENT_BLUE : "#636366"}
                            />
                          </TouchableOpacity>
                        );
                      })}

                      {!postCreateMembers.length ? (
                        <Text style={{ color: "#8E8E93", paddingHorizontal: 18, paddingVertical: 16 }}>
                          No members yet.
                        </Text>
                      ) : null}

                      {postCreateMembers.length > 1 ? (
                        <TouchableOpacity
                          onPress={() => {
                            const ids = postCreateMembers.map((m) => m.id);
                            setPaidByDraft((p) => ({
                              ...p,
                              mode: "multiple",
                              amounts: {
                                ...Object.fromEntries(ids.map((id) => [id, ""])),
                                ...p.amounts,
                              },
                            }));
                            setPaidByStep("multiple");
                          }}
                          style={{
                            marginHorizontal: 18,
                            marginTop: 16,
                            marginBottom: 8,
                            backgroundColor: "#2C2C2E",
                            borderRadius: 28,
                            paddingVertical: 12,
                            paddingHorizontal: 14,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                          }}
                        >
                          <View style={{ flexDirection: "row", width: 56, height: 32, alignItems: "center" }}>
                            {postCreateMembers.slice(0, 3).map((m, i) => (
                              <PersonAvatar
                                key={m.id}
                                name={m.shortName || m.name}
                                uri={resolvePersonPhotoUri({
                                  person: m.raw || m,
                                  contacts: deviceContacts,
                                  selfId: String(backendUser?._id || backendUser?.id || ""),
                                  backendUser,
                                })}
                                size={28}
                                borderWidth={1.5}
                                borderColor="#2C2C2E"
                                style={{ marginLeft: i === 0 ? 0 : -10, zIndex: 3 - i }}
                                textStyle={{ fontSize: 10 }}
                              />
                  ))}
                </View>
                          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600", flex: 1 }}>
                            Multiple people paid
                          </Text>
                          <Ionicons name="chevron-forward" size={18} color="#8E8E93" />
                        </TouchableOpacity>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {postCreateMembers.map((m) => {
                        const cur = currencySymbol(postCreateGroup?.currency || "INR");
                        return (
                          <View
                            key={m.id}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              paddingHorizontal: 18,
                              paddingVertical: 14,
                              gap: 12,
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: "#2C2C2E",
                            }}
                          >
                            <PersonAvatar
                              name={m.shortName || m.name}
                              uri={resolvePersonPhotoUri({
                                person: m.raw || m,
                                contacts: deviceContacts,
                                selfId: String(backendUser?._id || backendUser?.id || ""),
                                backendUser,
                              })}
                              size={42}
                            />
                            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                              {m.name}
                            </Text>
                            <View
                              style={{
                                minWidth: 96,
                                borderWidth: 1,
                                borderColor: "#3A3A3C",
                                borderRadius: 10,
                                paddingHorizontal: 10,
                                paddingVertical: 8,
                                backgroundColor: "#2C2C2E",
                              }}
                            >
                              <TextInput
                                value={paidByDraft.amounts[m.id] ?? ""}
                                onChangeText={(v) =>
                                  setPaidByDraft((p) => ({
                                    ...p,
                                    mode: "multiple",
                                    amounts: { ...p.amounts, [m.id]: v.replace(/[^0-9.]/g, "") },
                                  }))
                                }
                                keyboardType="decimal-pad"
                                placeholder={`${cur}0`}
                                placeholderTextColor="#636366"
                                style={{
                                  color: "#fff",
                                  fontSize: 15,
                                  fontWeight: "600",
                                  textAlign: "right",
                                  padding: 0,
                                }}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </>
                  )}
              </ScrollView>

              <View
                  style={{
                    paddingHorizontal: 18,
                    paddingTop: 8,
                    paddingBottom: paidByKeyboardInset > 0 ? 10 : Math.max(insets.bottom, 14),
                  }}
                >
                  {paidByStep === "multiple" ? (
                    <View style={{ alignItems: "center", marginBottom: 12 }}>
                      {(() => {
                        const cur = currencySymbol(postCreateGroup?.currency || "INR");
                        const total = parseFloat(quickExp.amount) || 0;
                        const added = postCreateMembers.reduce(
                          (s, m) => s + (parseFloat(paidByDraft.amounts[m.id]) || 0),
                          0
                        );
                        const left = Math.round((total - added) * 100) / 100;
                        const fmt = (n) => (n % 1 === 0 ? String(n) : n.toFixed(2));
                        return (
                          <>
                            <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>
                              {cur}{fmt(added)} of {cur}{fmt(total)}
                            </Text>
                            <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }}>
                              {cur}{fmt(left)} left
                            </Text>
                          </>
                        );
                      })()}
              </View>
                  ) : null}
                  <TouchableOpacity
                    onPress={confirmWhoPaidSheet}
                    style={{
                      backgroundColor: ACCENT_BLUE,
                      borderRadius: 28,
                      paddingVertical: 15,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Save</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>

          {/* What is this expense for? sheet */}
          <Modal
            visible={showExpenseForSheet}
            transparent
            animationType="slide"
            hardwareAccelerated
            onRequestClose={() => setShowExpenseForSheet(false)}
          >
            <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}>
              <Pressable style={StyleSheet.absoluteFillObject} onPress={() => { setShowExpenseForSheet(false); Keyboard.dismiss(); }} />
              <View
                style={{
                  backgroundColor: "#1C1C1E",
                  borderTopLeftRadius: 22,
                  borderTopRightRadius: 22,
                  paddingTop: 14,
                  paddingBottom: expenseForKeyboardInset,
                  maxHeight: "78%",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, marginBottom: 14 }}>
                  <Text style={{ flex: 1, color: "#fff", fontFamily: FONT.heading, fontSize: 20 }}>
                    What is this expense for?
                  </Text>
                  <TouchableOpacity
                    onPress={() => { setShowExpenseForSheet(false); Keyboard.dismiss(); }}
                    hitSlop={10}
                  >
                    <Ionicons name="close" size={22} color="#9CA3AF" />
                </TouchableOpacity>
              </View>

                <View style={{ paddingHorizontal: 18 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      borderWidth: 1.5,
                      borderColor: ACCENT_BLUE,
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      minHeight: 48,
                      marginBottom: 14,
                      gap: 8,
                    }}
                  >
                    {QUICK_EXPENSE_CATEGORIES.find((c) => c.key === quickExpDraft.categoryKey)?.emoji ? (
                      <Text style={{ fontSize: 18 }}>
                        {QUICK_EXPENSE_CATEGORIES.find((c) => c.key === quickExpDraft.categoryKey)?.emoji}
                      </Text>
                    ) : null}
                    <TextInput
                      value={quickExpDraft.description}
                      onChangeText={(v) => setQuickExpDraft((p) => ({ ...p, description: v }))}
                      placeholder="e.g., Coffee, Dinner, etc."
                      placeholderTextColor="#8E8E93"
                      autoFocus
                      style={{ flex: 1, color: "#fff", fontSize: 16, paddingVertical: 10 }}
                      returnKeyType="done"
                      onSubmitEditing={confirmExpenseForSheet}
                    />
                    </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingBottom: 16, paddingRight: 8 }}
                    keyboardShouldPersistTaps="handled"
                  >
                    {QUICK_EXPENSE_CATEGORIES.map((cat) => {
                      const active = quickExpDraft.categoryKey === cat.key;
                      return (
                        <TouchableOpacity
                          key={cat.key}
                          onPress={() =>
                            setQuickExpDraft((p) => ({
                              ...p,
                              categoryKey: cat.key,
                              description: p.description.trim() ? p.description : cat.label,
                            }))
                          }
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 6,
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 20,
                            backgroundColor: active ? ACCENT_BLUE : "#2C2C2E",
                          }}
                        >
                          <Text style={{ fontSize: 14 }}>{cat.emoji}</Text>
                          <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{cat.label}</Text>
                    </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  </View>

                <View
                  style={{
                    paddingHorizontal: 18,
                    paddingTop: 4,
                    paddingBottom: expenseForKeyboardInset > 0 ? 10 : Math.max(insets.bottom, 14),
                  }}
                >
                  <TouchableOpacity
                    onPress={confirmExpenseForSheet}
                    style={{
                      backgroundColor: ACCENT_BLUE,
                      borderRadius: 28,
                      paddingVertical: 15,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Next</Text>
                  </TouchableOpacity>
              </View>
              </View>
            </View>
          </Modal>
        </View>
      </Modal>

      {/* How to split */}
      <Modal
        visible={showHowToSplit}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => { setShowHowToSplit(false); Keyboard.dismiss(); }}
      >
        <View style={{ flex: 1, backgroundColor: CONTACTS_BG, paddingTop: insets.top }}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
            <TouchableOpacity
              onPress={() => { setShowHowToSplit(false); Keyboard.dismiss(); }}
              hitSlop={10}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 22, flex: 1 }}>How to split</Text>
          </View>

          <View style={{ flexGrow: 0, marginBottom: 10 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{
                paddingHorizontal: 16,
                gap: 8,
                alignItems: "center",
              }}
              keyboardShouldPersistTaps="handled"
            >
              {HOW_TO_SPLIT_TABS.map((tab) => {
                const active = splitDraft.method === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    onPress={() => {
                      setSplitDraft((p) => ({
                        ...p,
                        method: tab.key,
                        selectedIds:
                          tab.key === "equal"
                            ? (p.selectedIds.length ? p.selectedIds : postCreateMembers.map((m) => m.id))
                            : postCreateMembers.map((m) => m.id),
                      }));
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      alignSelf: "center",
                      gap: 6,
                      height: 36,
                      paddingHorizontal: 14,
                      borderRadius: 18,
                      backgroundColor: active ? ACCENT_BLUE : "#2C2C2E",
                    }}
                  >
                    {tab.glyph ? (
                      <Text style={{ color: "#fff", fontSize: 14, fontWeight: "800", lineHeight: 16 }}>{tab.glyph}</Text>
                    ) : (
                      <Ionicons name={tab.icon} size={15} color="#fff" />
                    )}
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700", lineHeight: 16 }}>{tab.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 140 + howToSplitKeyboardInset,
            }}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={{
                backgroundColor: "#1C1C1E",
                borderRadius: 18,
                paddingHorizontal: 16,
                paddingTop: 18,
                paddingBottom: 8,
              }}
            >
              <Text style={{ color: "#fff", fontFamily: FONT.heading, fontSize: 20, marginBottom: 4 }}>
                {splitDraft.method === "equal"
                  ? "Split equally"
                  : splitDraft.method === "exact"
                    ? "Split by exact amounts"
                    : splitDraft.method === "shares"
                      ? "Split by shares"
                      : "Split by percentages"}
              </Text>
              <Text style={{ color: "#8E8E93", fontSize: 13, marginBottom: 16, lineHeight: 18 }}>
                {splitDraft.method === "equal"
                  ? "Select people to split the amount equally"
                  : splitDraft.method === "exact"
                    ? "Enter specific amounts each person should pay"
                    : splitDraft.method === "shares"
                      ? "Divide the amount proportionally by shares"
                      : "Divide the total amount among people by % share"}
              </Text>

              {splitDraft.method === "shares" ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 10 }}>
                  <Text style={{ color: "#8E8E93", fontSize: 12, fontWeight: "600" }}>Person</Text>
                  <Text style={{ color: "#8E8E93", fontSize: 12, fontWeight: "600" }}>Shares</Text>
                </View>
              ) : null}

              {postCreateMembers.map((m) => {
                const selected = splitDraft.selectedIds.includes(m.id);
                const cur = currencySymbol(postCreateGroup?.currency || "INR");
                return (
                  <View
                    key={m.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: 12,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: "#2C2C2E",
                      gap: 12,
                    }}
                  >
                    <PersonAvatar
                      name={m.shortName || m.name}
                      uri={resolvePersonPhotoUri({
                        person: m.raw || m,
                        contacts: deviceContacts,
                        selfId: String(backendUser?._id || backendUser?.id || ""),
                        backendUser,
                      })}
                      size={40}
                    />
                    <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                      {m.name}
                    </Text>

                    {splitDraft.method === "equal" ? (
                      <TouchableOpacity
                        onPress={() => {
                          setSplitDraft((p) => ({
                            ...p,
                            selectedIds: selected
                              ? p.selectedIds.filter((id) => id !== m.id)
                              : [...p.selectedIds, m.id],
                          }));
                        }}
                        hitSlop={8}
                      >
                        <Ionicons
                          name={selected ? "checkbox" : "square-outline"}
                          size={24}
                          color={selected ? ACCENT_BLUE : "#636366"}
                        />
                      </TouchableOpacity>
                    ) : null}

                    {splitDraft.method === "exact" ? (
                      <View
                        style={{
                          minWidth: 96,
                          borderWidth: 1,
                          borderColor: "#3A3A3C",
                          borderRadius: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          backgroundColor: "#2C2C2E",
                        }}
                      >
                        <TextInput
                          value={splitDraft.exact[m.id] ?? ""}
                          onChangeText={(v) =>
                            setSplitDraft((p) => ({
                              ...p,
                              exact: { ...p.exact, [m.id]: v.replace(/[^0-9.]/g, "") },
                              selectedIds: p.selectedIds.includes(m.id)
                                ? p.selectedIds
                                : [...p.selectedIds, m.id],
                            }))
                          }
                          keyboardType="decimal-pad"
                          placeholder={`${cur}0`}
                          placeholderTextColor="#636366"
                          style={{ color: "#fff", fontSize: 15, fontWeight: "600", textAlign: "right", padding: 0 }}
                        />
                      </View>
                    ) : null}

                    {splitDraft.method === "shares" ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <TouchableOpacity
                          onPress={() =>
                            setSplitDraft((p) => {
                              const next = Math.max(0, (parseInt(p.shares[m.id] || "0", 10) || 0) - 1);
                              return {
                                ...p,
                                shares: { ...p.shares, [m.id]: String(next) },
                              };
                            })
                          }
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            backgroundColor: "#2C2C2E",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Ionicons name="remove" size={18} color="#fff" />
                        </TouchableOpacity>
                        <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700", minWidth: 20, textAlign: "center" }}>
                          {parseInt(splitDraft.shares[m.id] || "0", 10) || 0}
                        </Text>
                        <TouchableOpacity
                          onPress={() =>
                            setSplitDraft((p) => {
                              const next = (parseInt(p.shares[m.id] || "0", 10) || 0) + 1;
                              return {
                                ...p,
                                shares: { ...p.shares, [m.id]: String(next) },
                              };
                            })
                          }
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            backgroundColor: "#2C2C2E",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Ionicons name="add" size={18} color="#fff" />
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    {splitDraft.method === "percentage" ? (
                      <View
                        style={{
                          minWidth: 84,
                          borderWidth: 1,
                          borderColor: "#3A3A3C",
                          borderRadius: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          backgroundColor: "#2C2C2E",
                        }}
                      >
                        <TextInput
                          value={splitDraft.percentage[m.id] ?? ""}
                          onChangeText={(v) =>
                            setSplitDraft((p) => ({
                              ...p,
                              percentage: { ...p.percentage, [m.id]: v.replace(/[^0-9.]/g, "") },
                              selectedIds: p.selectedIds.includes(m.id)
                                ? p.selectedIds
                                : [...p.selectedIds, m.id],
                            }))
                          }
                          keyboardType="decimal-pad"
                          placeholder="0%"
                          placeholderTextColor="#636366"
                          style={{ color: "#fff", fontSize: 15, fontWeight: "600", textAlign: "right", padding: 0 }}
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}

              {!postCreateMembers.length ? (
                <Text style={{ color: "#8E8E93", fontSize: 14, paddingVertical: 20, textAlign: "center" }}>
                  No members in this group yet.
                </Text>
              ) : null}
            </View>
          </ScrollView>

          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: howToSplitKeyboardInset,
              paddingHorizontal: 20,
                paddingTop: 12,
              paddingBottom: howToSplitKeyboardInset > 0 ? 10 : Math.max(insets.bottom, 16),
              backgroundColor: CONTACTS_BG,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: "#2C2C2E",
            }}
          >
            {(() => {
              const cur = currencySymbol(postCreateGroup?.currency || "INR");
              const amount = parseFloat(quickExp.amount) || 0;
              const selectedCount = splitDraft.selectedIds.length;
              if (splitDraft.method === "equal") {
                const per = selectedCount > 0 ? amount / selectedCount : 0;
                const allSelected =
                  postCreateMembers.length > 0 &&
                  selectedCount === postCreateMembers.length;
                return (
                  <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>
                        {cur}{per.toFixed(per % 1 === 0 ? 0 : 2)} per person
                      </Text>
                      <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }}>
                        ({selectedCount} {selectedCount === 1 ? "person" : "people"} selected)
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setSplitDraft((p) => ({
                          ...p,
                          selectedIds: allSelected ? [] : postCreateMembers.map((m) => m.id),
                        }));
                      }}
                      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                    >
                      <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>Select All</Text>
                      <Ionicons
                        name={allSelected ? "checkbox" : "square-outline"}
                        size={22}
                        color={allSelected ? ACCENT_BLUE : "#636366"}
                      />
              </TouchableOpacity>
            </View>
                );
              }
              if (splitDraft.method === "exact") {
                const added = postCreateMembers.reduce(
                  (s, m) => s + (parseFloat(splitDraft.exact[m.id]) || 0),
                  0
                );
                const left = Math.round((amount - added) * 100) / 100;
                return (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>
                      Amount Added {cur}{added.toFixed(added % 1 === 0 ? 0 : 2)}
                    </Text>
                    <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }}>
                      Amount Left {cur}{left.toFixed(left % 1 === 0 ? 0 : 2)}
                    </Text>
                  </View>
                );
              }
              if (splitDraft.method === "shares") {
                const totalShares = postCreateMembers.reduce(
                  (s, m) => s + (parseInt(splitDraft.shares[m.id] || "0", 10) || 0),
                  0
                );
                return (
                  <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16, textAlign: "center", marginBottom: 12 }}>
                    Total {totalShares} {totalShares === 1 ? "Share" : "Shares"}
                  </Text>
                );
              }
              const pctAdded = postCreateMembers.reduce(
                (s, m) => s + (parseFloat(splitDraft.percentage[m.id]) || 0),
                0
              );
              const pctLeft = Math.round((100 - pctAdded) * 10) / 10;
              return (
                <View style={{ alignItems: "center", marginBottom: 12 }}>
                  <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>
                    {pctAdded % 1 === 0 ? pctAdded : pctAdded.toFixed(1)}% added
                  </Text>
                  <Text style={{ color: "#8E8E93", fontSize: 13, marginTop: 2 }}>
                    {pctLeft % 1 === 0 ? pctLeft : pctLeft.toFixed(1)}% Left
                  </Text>
                </View>
              );
            })()}

            <TouchableOpacity
              onPress={confirmHowToSplit}
              style={{
                backgroundColor: ACCENT_BLUE,
                borderRadius: 28,
                paddingVertical: 15,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontFamily: FONT.headingSemi, fontSize: 16 }}>Next</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Join Group Modal ── */}
      <Modal visible={showJoin} animationType="slide" transparent hardwareAccelerated onRequestClose={() => { setShowJoin(false); resetJoinScanner(); }}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.85)", paddingBottom: keyboardInset }}>
          <TouchableOpacity style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} activeOpacity={1} onPress={() => { setShowJoin(false); resetJoinScanner(); }} />

          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#0f172a", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: keyboardInset > 0 ? 16 : 40 }}>
            {/* Handle */}
            <View style={{ width: 40, height: 4, backgroundColor: "#334155", borderRadius: 2, alignSelf: "center", marginTop: 12, marginBottom: 16 }} />
            <Text style={{ color: "white", fontWeight: "800", fontSize: 20, paddingHorizontal: 24, marginBottom: 16 }}>Join a Group</Text>

            {/* Tabs */}
            <View style={{ flexDirection: "row", marginHorizontal: 24, marginBottom: 20, backgroundColor: "#1e293b", borderRadius: 12, padding: 4 }}>
              {[{ key: "scan", icon: "qr-code-outline", label: "Scan" }, { key: "upload", icon: "image-outline", label: "Upload" }, { key: "link", icon: "link-outline", label: "Link" }].map((t) => (
                <TouchableOpacity key={t.key} onPress={() => { setJoinTab(t.key); resetJoinScanner(); }}
                  style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, borderRadius: 10, backgroundColor: joinTab === t.key ? "#9AEA62" : "transparent" }}>
                  <Ionicons name={t.icon} size={15} color={joinTab === t.key ? "#081126" : "#64748b"} />
                  <Text style={{ color: joinTab === t.key ? "#081126" : "#64748b", fontWeight: "700", fontSize: 13 }}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Scan Tab */}
            {joinTab === "scan" && (
              <View style={{ marginHorizontal: 24, marginBottom: 20 }}>
                {!cameraPermission?.granted ? (
                  <View style={{ alignItems: "center", paddingVertical: 32, gap: 14 }}>
                    <Ionicons name="camera-outline" size={52} color="#64748b" />
                    <Text style={{ color: "#94a3b8", textAlign: "center", fontSize: 14 }}>Camera permission needed{"\n"}to scan QR codes</Text>
                    <TouchableOpacity onPress={requestCameraPermission}
                      style={{ backgroundColor: "#9AEA62", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 }}>
                      <Text style={{ color: "#081126", fontWeight: "700", fontSize: 14 }}>Allow Camera</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ borderRadius: 20, overflow: "hidden" }}>
                    <CameraView
                      style={{ width: "100%", aspectRatio: 1 }}
                      facing="back"
                      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                      onBarcodeScanned={scanned ? undefined : handleQRScanned}
                    />
                    {/* Corner viewfinder */}
                    <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
                      {["tl", "tr", "bl", "br"].map((corner) => (
                        <View key={corner} style={{
                          position: "absolute",
                          width: 28, height: 28,
                          borderColor: "#9AEA62", borderWidth: 3,
                          ...(corner.includes("t") ? { top: "25%", borderBottomWidth: 0 } : { bottom: "25%", borderTopWidth: 0 }),
                          ...(corner.includes("l") ? { left: "25%", borderRightWidth: 0, borderTopLeftRadius: 4, borderBottomLeftRadius: 4 } : { right: "25%", borderLeftWidth: 0, borderTopRightRadius: 4, borderBottomRightRadius: 4 }),
                        }} />
                      ))}
                      <Text style={{ color: "white", marginTop: "60%", fontWeight: "600", fontSize: 13, textShadowColor: "black", textShadowRadius: 4 }}>
                        {joining ? "Joining…" : "Align QR code in frame"}
                      </Text>
                    </View>
                    {joining && (
                      <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", gap: 12 }}>
                        <ActivityIndicator size="large" color="#9AEA62" />
                        <Text style={{ color: "white", fontWeight: "600" }}>Joining group…</Text>
                      </View>
                    )}
                    {/* Retry button after failed scan */}
                    {scanned && !joining && (
                      <TouchableOpacity
                        onPress={resetJoinScanner}
                        style={{ position: "absolute", bottom: 16, alignSelf: "center", backgroundColor: "#9AEA62", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 }}>
                        <Text style={{ color: "#081126", fontWeight: "700" }}>Tap to scan again</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            )}

            {/* Upload Tab */}
            {joinTab === "upload" && (
              <View style={{ marginHorizontal: 24, marginBottom: 20, alignItems: "center", gap: 16 }}>
                <View style={{ width: "100%", borderWidth: 2, borderColor: "#1e293b", borderStyle: "dashed", borderRadius: 16, paddingVertical: 40, alignItems: "center", gap: 10 }}>
                  <Ionicons name="image-outline" size={48} color="#64748b" />
                  <Text style={{ color: "#94a3b8", textAlign: "center", fontSize: 14 }}>Upload a screenshot or photo{"\n"}containing the QR code</Text>
                </View>
                <TouchableOpacity onPress={handleUploadQR} disabled={joining}
                  style={{ width: "100%", backgroundColor: "#9AEA62", borderRadius: 14, paddingVertical: 14, alignItems: "center", opacity: joining ? 0.6 : 1 }}>
                  {joining ? <ActivityIndicator color="#081126" /> : <Text style={{ color: "#081126", fontWeight: "700", fontSize: 15 }}>Choose Image</Text>}
                </TouchableOpacity>
              </View>
            )}

            {/* Link Tab */}
            {joinTab === "link" && (
              <View style={{ marginHorizontal: 24, marginBottom: 20, gap: 12 }}>
                <Text style={{ color: "#94a3b8", fontSize: 13 }}>Paste a PlayFlash invite link or share code</Text>
                <TextInput
                  value={joinUrl}
                  onChangeText={setJoinUrl}
                  placeholder="Invite code or playflash:// link"
                  placeholderTextColor="#475569"
                  style={{ backgroundColor: "#1e293b", borderRadius: 12, padding: 14, color: "white", fontSize: 14, borderWidth: 1, borderColor: "#334155" }}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  onPress={() => joinGroup(extractTricountShareId(joinUrl))}
                  disabled={!joinUrl.trim() || joining}
                  style={{ backgroundColor: "#9AEA62", borderRadius: 14, paddingVertical: 14, alignItems: "center", opacity: (!joinUrl.trim() || joining) ? 0.5 : 1 }}
                >
                  {joining ? <ActivityIndicator color="#081126" /> : <Text style={{ color: "#081126", fontWeight: "700", fontSize: 15 }}>Join Group</Text>}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      <ReceiptScannerModal
        visible={showReceiptScanner}
        onClose={() => {
          setShowReceiptScanner(false);
          setQuickReceiptScanning(false);
        }}
        onConfirm={handleQuickReceiptConfirm}
        defaultCurrency={postCreateGroup?.currency || "INR"}
      />

    </SafeAreaView>
    </View>
  );
}
