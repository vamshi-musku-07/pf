import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { getUserByIdAPI } from "@/services/AuthApi";
import { getPlayersByTeamAPI } from "@/services/PlayerApi";
import { extractPlayersFromApiResponse } from "@/lib/playerRoster";
import { showToast } from "@/context/ToastContext";
import { useAIRefresh } from "@/lib/aiEvents";
import { PlayerAvatar, FONT } from "./helpers";
import { fonts } from "@/constants/typography";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";

const APP_GREEN = "#9AEA62";
const APP_GREEN_DARK = "#00B665";
const CURRENCY = "₹";
const EMPTY_BILLS_IMG = require("@/assets/images/tricount/split-bill-empty-groups.png");
const EMPTY_SETTLED_IMG = require("@/assets/images/tricount/history-empty-transparent.png");

const CATEGORIES = [
  { key: "court", label: "Court", icon: "tennisball-outline", image: require("@/assets/images/tricount/bill-court.png") },
  { key: "equipment", label: "Equipment", icon: "bag-handle-outline", image: require("@/assets/images/tricount/bill-equipment.png") },
  { key: "snacks", label: "Snacks", icon: "fast-food-outline", image: require("@/assets/images/tricount/bill-snacks.png") },
  { key: "other", label: "Other", icon: "receipt-outline", image: require("@/assets/images/tricount/bill-other.png") },
];

const billsStorageKey = (teamId) => `team_bills_v1:${String(teamId || "")}`;
const retiredStorageKey = (teamId) => `team_retired_v1:${String(teamId || "")}`;

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function formatMoney(n) {
  const val = Math.abs(round2(n));
  if (Number.isInteger(val)) return `${CURRENCY}${val.toLocaleString("en-IN")}`;
  return `${CURRENCY}${val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function computeBalances(members, bills, settlements) {
  const net = {};
  for (const m of members) {
    net[m.id] = 0;
  }

  for (const bill of bills) {
    const amount = round2(bill.amount);
    if (amount <= 0) continue;
    if (net[bill.paidById] === undefined) net[bill.paidById] = 0;
    net[bill.paidById] = round2(net[bill.paidById] + amount);

    for (const share of bill.shares || []) {
      const sAmt = round2(share.amount);
      if (sAmt <= 0) continue;
      if (net[share.memberId] === undefined) net[share.memberId] = 0;
      net[share.memberId] = round2(net[share.memberId] - sAmt);
    }
  }

  for (const s of settlements) {
    const amt = round2(s.amount);
    if (amt <= 0) continue;
    if (net[s.fromId] === undefined) net[s.fromId] = 0;
    if (net[s.toId] === undefined) net[s.toId] = 0;
    // fromId paid toId, so fromId's balance increases and toId's decreases
    net[s.fromId] = round2(net[s.fromId] + amt);
    net[s.toId] = round2(net[s.toId] - amt);
  }

  // Greedy minimal settlement transfers
  const creditors = [];
  const debtors = [];
  for (const [id, bal] of Object.entries(net)) {
    const b = round2(bal);
    if (b > 0.01) creditors.push({ id, amount: b });
    else if (b < -0.01) debtors.push({ id, amount: -b });
  }
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = round2(Math.min(d.amount, c.amount));
    if (amt > 0.01) {
      transfers.push({ fromId: d.id, toId: c.id, amount: amt });
    }
    d.amount = round2(d.amount - amt);
    c.amount = round2(c.amount - amt);
    if (d.amount <= 0.01) i += 1;
    if (c.amount <= 0.01) j += 1;
  }

  return { net, transfers };
}

export default function BillTab({
  team,
  teamId,
  players = [],
  isOwner = false,
  refreshing = false,
  onRefresh,
}) {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const { backendUser } = useBackendAuth();

  const myId = String(backendUser?.id || backendUser?._id || "");
  const myName = String(
    backendUser?.fullname || backendUser?.name || backendUser?.username || "You",
  ).trim();
  const myAvatar = backendUser?.profileImage || backendUser?.avatar || null;

  const [hostProfile, setHostProfile] = useState(null);
  const [opponentMembers, setOpponentMembers] = useState([]);
  const [retiredIds, setRetiredIds] = useState([]);
  const [bills, setBills] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [subTab, setSubTab] = useState("bills"); // "bills" | "balances"

  // Add Bill modal state
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [amountText, setAmountText] = useState("");
  const [category, setCategory] = useState("court");
  const [splitScope, setSplitScope] = useState("team"); // "team" | "both" | "opponents"
  const [paidById, setPaidById] = useState("");
  const [splitMode, setSplitMode] = useState("equal"); // "equal" | "custom"
  const [selectedIds, setSelectedIds] = useState([]);
  const [customAmounts, setCustomAmounts] = useState({});
  const [savingBill, setSavingBill] = useState(false);
  const [formError, setFormError] = useState("");

  // Detail modal state
  const [activeBill, setActiveBill] = useState(null);

  const creatorId = String(
    team?.createdBy?._id || team?.createdBy?.id || team?.createdBy || "",
  );

  // Load host profile if current user is not the creator
  useEffect(() => {
    if (!creatorId || creatorId === myId) return;
    let alive = true;
    getUserByIdAPI(creatorId)
      .then((res) => {
        if (!alive) return;
        const u = res?.user || res?.data || res;
        if (u && (u.fullname || u.name || u.username)) {
          setHostProfile({
            id: creatorId,
            name: String(u.fullname || u.name || u.username).trim(),
            avatar: u.profileImage || u.avatar || null,
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [creatorId, myId]);

  // Load opponent team players if this team has opponents
  useEffect(() => {
    const opponents = Array.isArray(team?.opponents) ? team.opponents : [];
    const oppEntries = opponents
      .map((o) => {
        const ref = o?.opponentTeamId;
        const id = String(ref?._id || ref?.id || (typeof ref === "string" ? ref : ""));
        const oppName = String(ref?.teamName || o?.teamName || "Opponent").trim();
        return id ? { id, oppName } : null;
      })
      .filter(Boolean);

    if (oppEntries.length === 0) {
      setOpponentMembers([]);
      return;
    }

    let alive = true;
    Promise.all(
      oppEntries.map(async ({ id, oppName }) => {
        try {
          const res = await getPlayersByTeamAPI(id);
          const list = extractPlayersFromApiResponse(res);
          return list.map((p) => {
            const pId = String(p?.userId || p?._id || p?.id || "");
            const fullFromParts = [p?.firstName, p?.lastName].filter(Boolean).join(" ").trim();
            const name = String(
              fullFromParts || p?.playerName || p?.fullname || p?.name || p?.username || "Player",
            ).trim();
            return pId
              ? {
                  id: pId,
                  name,
                  avatar: p?.profilePicture || p?.playerimage || p?.profileImage || p?.avatar || null,
                  isHost: false,
                  isMe: pId === myId,
                  side: "opponent",
                  teamLabel: oppName,
                }
              : null;
          }).filter(Boolean);
        } catch {
          return [];
        }
      }),
    ).then((groups) => {
      if (!alive) return;
      const dedup = new Map();
      for (const m of groups.flat()) {
        if (!dedup.has(m.id)) dedup.set(m.id, m);
      }
      setOpponentMembers(Array.from(dedup.values()));
    });

    return () => {
      alive = false;
    };
  }, [team?.opponents, myId]);

  // Load retired IDs + persisted bills/settlements
  const loadStoredData = useCallback(async () => {
    if (!teamId) return;
    try {
      const [rawBills, rawRetired] = await Promise.all([
        AsyncStorage.getItem(billsStorageKey(teamId)),
        AsyncStorage.getItem(retiredStorageKey(teamId)),
      ]);
      if (rawBills) {
        const parsed = JSON.parse(rawBills);
        setBills(Array.isArray(parsed?.bills) ? parsed.bills : []);
        setSettlements(Array.isArray(parsed?.settlements) ? parsed.settlements : []);
      } else {
        setBills([]);
        setSettlements([]);
      }
      if (rawRetired) {
        const parsedR = JSON.parse(rawRetired);
        if (Array.isArray(parsedR)) {
          setRetiredIds(parsedR.map((r) => String(r?.id || r?._id || r)));
        }
      }
    } catch {
      /* ignore */
    }
  }, [teamId]);

  useEffect(() => {
    loadStoredData();
  }, [loadStoredData]);

  useAIRefresh(["bills", "teams"], loadStoredData);

  const persistData = useCallback(
    async (nextBills, nextSettlements) => {
      setBills(nextBills);
      setSettlements(nextSettlements);
      if (!teamId) return;
      try {
        await AsyncStorage.setItem(
          billsStorageKey(teamId),
          JSON.stringify({ bills: nextBills, settlements: nextSettlements }),
        );
      } catch {
        /* ignore */
      }
    },
    [teamId],
  );

  // Build strict team-only roster: host + active playing members (no contacts/external)
  const teamMembers = useMemo(() => {
    const map = new Map();

    // 1. Add host/creator first
    if (creatorId) {
      const isMe = creatorId === myId;
      map.set(creatorId, {
        id: creatorId,
        name: isMe ? myName : hostProfile?.name || "Team Host",
        avatar: isMe ? myAvatar : hostProfile?.avatar || null,
        isHost: true,
        isMe,
      });
    } else if (myId) {
      map.set(myId, {
        id: myId,
        name: myName,
        avatar: myAvatar,
        isHost: isOwner,
        isMe: true,
      });
    }

    // 2. Add active playing team members (exclude pending-invite-only & retired)
    const retiredSet = new Set(retiredIds);
    for (const p of players || []) {
      const pId = String(p?.userId || p?._id || p?.id || "");
      if (!pId) continue;
      if (retiredSet.has(String(p?._id || p?.id || "")) || retiredSet.has(pId)) continue;

      const isExplicitPending =
        p?.invitationStatus === "pending" &&
        !p?.invitationAcceptedAt &&
        !p?.isAccepted &&
        Boolean(p?.email || p?.phone || p?.phoneNumber);
      if (isExplicitPending) continue;

      if (!map.has(pId)) {
        const fullFromParts = [p?.firstName, p?.lastName].filter(Boolean).join(" ").trim();
        const name = String(
          fullFromParts || p?.playerName || p?.fullname || p?.name || p?.username || "Player",
        ).trim();
        map.set(pId, {
          id: pId,
          name,
          avatar: p?.profilePicture || p?.playerimage || p?.profileImage || p?.avatar || null,
          isHost: pId === creatorId,
          isMe: pId === myId,
        });
      }
    }

    return Array.from(map.values());
  }, [creatorId, myId, myName, myAvatar, hostProfile, isOwner, players, retiredIds]);

  const allMembers = useMemo(() => {
    const map = new Map();
    for (const m of teamMembers) map.set(m.id, { ...m, side: "team" });
    for (const o of opponentMembers) {
      if (!map.has(o.id)) map.set(o.id, o);
    }
    return Array.from(map.values());
  }, [teamMembers, opponentMembers]);

  const scopedMembers = useMemo(() => {
    if (splitScope === "opponents") return opponentMembers;
    if (splitScope === "both") return allMembers;
    return teamMembers;
  }, [splitScope, teamMembers, opponentMembers, allMembers]);

  const memberById = useMemo(() => {
    const m = {};
    for (const item of allMembers) m[item.id] = item;
    return m;
  }, [allMembers]);

  const { net, transfers } = useMemo(
    () => computeBalances(allMembers, bills, settlements),
    [allMembers, bills, settlements],
  );

  const totalSpend = useMemo(
    () => round2(bills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0)),
    [bills],
  );

  const myBalance = round2(net[myId] || 0);

  const openAddModal = () => {
    setTitle("");
    setAmountText("");
    setCategory("court");
    setSplitScope("team");
    setPaidById(memberById[myId] ? myId : teamMembers[0]?.id || "");
    setSplitMode("equal");
    setSelectedIds(teamMembers.map((m) => m.id));
    setCustomAmounts({});
    setFormError("");
    setAddOpen(true);
  };

  const handleChangeScope = (nextScope) => {
    setSplitScope(nextScope);
    const nextList =
      nextScope === "opponents"
        ? opponentMembers
        : nextScope === "both"
          ? allMembers
          : teamMembers;
    setSelectedIds(nextList.map((m) => m.id));
    setFormError("");
  };

  const toggleMember = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const allSelected =
    scopedMembers.length > 0 &&
    scopedMembers.every((m) => selectedIds.includes(m.id));

  const parsedAmount = round2(parseFloat(String(amountText).replace(/[^0-9.]/g, "")) || 0);

  const customSum = useMemo(() => {
    return round2(
      selectedIds.reduce(
        (sum, id) => sum + (parseFloat(String(customAmounts[id] || "0").replace(/[^0-9.]/g, "")) || 0),
        0,
      ),
    );
  }, [selectedIds, customAmounts]);

  const handleSaveBill = async () => {
    setFormError("");
    const catObj = CATEGORIES.find((c) => c.key === category);
    const cleanTitle = category === "other" ? title.trim() : catObj?.label || "Bill";
    if (category === "other" && !cleanTitle) {
      setFormError("Please enter a bill title.");
      return;
    }
    if (parsedAmount <= 0) {
      setFormError("Please enter a valid amount greater than 0.");
      return;
    }
    if (!paidById) {
      setFormError("Please select who paid.");
      return;
    }
    if (selectedIds.length === 0) {
      setFormError("Select at least one team member to split with.");
      return;
    }

    let shares = [];
    if (splitMode === "equal") {
      const each = round2(parsedAmount / selectedIds.length);
      let remaining = parsedAmount;
      shares = selectedIds.map((memberId, idx) => {
        const amt = idx === selectedIds.length - 1 ? round2(remaining) : each;
        remaining = round2(remaining - amt);
        return { memberId, amount: amt };
      });
    } else {
      if (Math.abs(customSum - parsedAmount) > 0.05) {
        setFormError(
          `Split amounts (${formatMoney(customSum)}) must equal ${formatMoney(parsedAmount)}.`,
        );
        return;
      }
      shares = selectedIds
        .map((memberId) => ({
          memberId,
          amount: round2(parseFloat(String(customAmounts[memberId] || "0").replace(/[^0-9.]/g, "")) || 0),
        }))
        .filter((s) => s.amount > 0);
    }

    const newBill = {
      id: `bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      amount: parsedAmount,
      category,
      paidById,
      splitMode,
      shares,
      createdAt: new Date().toISOString(),
    };

    setSavingBill(true);
    try {
      await persistData([newBill, ...bills], settlements);
      setAddOpen(false);
      showToast("Bill added", "success");
    } finally {
      setSavingBill(false);
    }
  };

  const handleDeleteBill = (bill) => {
    Alert.alert("Delete bill?", `Remove "${bill.title}" (${formatMoney(bill.amount)})?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const next = bills.filter((b) => b.id !== bill.id);
          await persistData(next, settlements);
          setActiveBill(null);
          showToast("Bill deleted", "success");
        },
      },
    ]);
  };

  const handleSettle = (transfer) => {
    const fromName = memberById[transfer.fromId]?.name || "Member";
    const toName = memberById[transfer.toId]?.name || "Member";
    Alert.alert(
      "Mark as settled?",
      `Record that ${fromName} paid ${toName} ${formatMoney(transfer.amount)}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Mark Settled",
          onPress: async () => {
            const nextSettlement = {
              id: `settle_${Date.now()}`,
              fromId: transfer.fromId,
              toId: transfer.toId,
              amount: transfer.amount,
              createdAt: new Date().toISOString(),
            };
            await persistData(bills, [nextSettlement, ...settlements]);
            showToast("Marked as settled", "success");
          },
        },
      ],
    );
  };

  // Always use a clean white theme matching the redesigned Split Bill UI
  const pageBg = "#FFFFFF";
  const cardBg = "#FFFFFF";
  const softCardBg = "#F7F8FA";
  const borderCol = "#E5E7EB";
  const mutedBg = "#F3F4F6";
  const ink = "#0B1324";
  const inkDim = "#6B7280";

  return (
    <View style={{ flex: 1, backgroundColor: pageBg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 110 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                loadStoredData();
                onRefresh();
              }}
              tintColor={APP_GREEN_DARK}
            />
          ) : undefined
        }
      >
        {/* Split Bill Header Metrics (White Theme) */}
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
          <View
            style={{
              flex: 1,
              backgroundColor: softCardBg,
              borderRadius: 18,
              padding: 15,
              borderWidth: 1,
              borderColor: borderCol,
            }}
          >
            <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: inkDim, letterSpacing: 0.6 }}>
              TOTAL SPEND
            </Text>
            <Text
              style={{
                fontSize: 26,
                fontFamily: fonts.oswaldBold,
                color: ink,
                marginTop: 4,
              }}
              numberOfLines={1}
            >
              {formatMoney(totalSpend)}
            </Text>
            <Text style={{ fontSize: 12, fontFamily: fonts.medium, color: inkDim, marginTop: 2 }}>
              {teamMembers.length} {teamMembers.length === 1 ? "member" : "members"} • {bills.length}{" "}
              {bills.length === 1 ? "bill" : "bills"}
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor:
                myBalance > 0.01
                  ? "#F0FDE8"
                  : myBalance < -0.01
                    ? "#FEF2F2"
                    : softCardBg,
              borderRadius: 18,
              padding: 15,
              borderWidth: 1,
              borderColor:
                myBalance > 0.01
                  ? "#BBF7D0"
                  : myBalance < -0.01
                    ? "#FECACA"
                    : borderCol,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontFamily: fonts.bold,
                letterSpacing: 0.6,
                color:
                  myBalance > 0.01
                    ? APP_GREEN_DARK
                    : myBalance < -0.01
                      ? "#DC2626"
                      : inkDim,
              }}
            >
              {myBalance > 0.01 ? "YOU ARE OWED" : myBalance < -0.01 ? "YOU OWE" : "YOUR BALANCE"}
            </Text>
            <Text
              style={{
                fontSize: 26,
                fontFamily: fonts.oswaldBold,
                color:
                  myBalance > 0.01
                    ? APP_GREEN_DARK
                    : myBalance < -0.01
                      ? "#DC2626"
                      : ink,
                marginTop: 4,
              }}
              numberOfLines={1}
            >
              {Math.abs(myBalance) <= 0.01 ? `${CURRENCY}0` : formatMoney(myBalance)}
            </Text>
            <Text style={{ fontSize: 12, fontFamily: fonts.medium, color: inkDim, marginTop: 2 }}>
              {Math.abs(myBalance) <= 0.01 ? "All settled up" : "Net team balance"}
            </Text>
          </View>
        </View>

        {/* Primary Pill CTA */}
        <TouchableOpacity
          onPress={openAddModal}
          activeOpacity={0.85}
          style={{
            height: 50,
            borderRadius: 28,
            backgroundColor: APP_GREEN,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            marginBottom: 16,
            shadowColor: APP_GREEN_DARK,
            shadowOpacity: 0.22,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 3,
          }}
        >
          <Ionicons name="add" size={20} color="#081126" />
          <Text style={{ fontSize: 15, fontFamily: fonts.oswaldBold, color: "#081126", letterSpacing: 0.5 }}>
            ADD EXPENSE
          </Text>
        </TouchableOpacity>

        {/* Sub-Tabs */}
        <View
          style={{
            flexDirection: "row",
            backgroundColor: mutedBg,
            borderRadius: 14,
            padding: 4,
            marginBottom: 16,
          }}
        >
          {[
            { key: "bills", label: `Expenses (${bills.length})` },
            { key: "balances", label: `Balances (${transfers.length})` },
          ].map((tab) => {
            const active = subTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => setSubTab(tab.key)}
                activeOpacity={0.8}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 11,
                  backgroundColor: active ? cardBg : "transparent",
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: 13.5,
                    fontFamily: active ? fonts.bold : fonts.medium,
                    color: active ? ink : inkDim,
                  }}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {subTab === "bills" ? (
          bills.length === 0 ? (
            <View
              style={{
                backgroundColor: softCardBg,
                borderRadius: 22,
                paddingVertical: 28,
                paddingHorizontal: 22,
                alignItems: "center",
                borderWidth: 1,
                borderColor: borderCol,
              }}
            >
              <Image
                source={EMPTY_BILLS_IMG}
                style={{ width: 170, height: 150, marginBottom: 14 }}
                resizeMode="contain"
              />
              <Text style={{ fontSize: 20, fontFamily: fonts.oswaldBold, color: ink, letterSpacing: 0.3 }}>
                NO EXPENSES YET
              </Text>
              <Text
                style={{
                  fontSize: 13.5,
                  fontFamily: fonts.medium,
                  color: inkDim,
                  textAlign: "center",
                  marginTop: 6,
                  lineHeight: 20,
                }}
              >
                Split court bookings, gear, or snacks with your team or opponents.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {bills.map((bill) => {
                const cat = CATEGORIES.find((c) => c.key === bill.category) || CATEGORIES[3];
                const payer = memberById[bill.paidById];
                const myShare = bill.shares?.find((s) => s.memberId === myId)?.amount || 0;
                return (
                  <TouchableOpacity
                    key={bill.id}
                    onPress={() => setActiveBill(bill)}
                    activeOpacity={0.82}
                    style={{
                      backgroundColor: cardBg,
                      borderRadius: 16,
                      padding: 14,
                      borderWidth: 1,
                      borderColor: borderCol,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 14,
                        backgroundColor: "#F7F8FA",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      <Image
                        source={cat.image}
                        style={{ width: 40, height: 40 }}
                        resizeMode="contain"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{ fontSize: 15, fontFamily: fonts.bold, color: ink }}
                        numberOfLines={1}
                      >
                        {bill.title}
                      </Text>
                      <Text
                        style={{ fontSize: 12.5, fontFamily: fonts.medium, color: inkDim, marginTop: 2 }}
                        numberOfLines={1}
                      >
                        Paid by {payer?.isMe ? "You" : payer?.name || "Member"} •{" "}
                        {bill.shares?.length || 0} split • {formatShortDate(bill.createdAt)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={{ fontSize: 15.5, fontFamily: fonts.bold, color: ink }}>
                        {formatMoney(bill.amount)}
                      </Text>
                      {myShare > 0 ? (
                        <Text style={{ fontSize: 11.5, fontFamily: fonts.medium, color: inkDim, marginTop: 2 }}>
                          Your share {formatMoney(myShare)}
                        </Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )
        ) : (
          <View style={{ gap: 16 }}>
            {/* Who Owes Whom */}
            <View>
              <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: inkDim, marginBottom: 8, letterSpacing: 0.5 }}>
                SETTLEMENTS
              </Text>
              {transfers.length === 0 ? (
                <View
                  style={{
                    backgroundColor: softCardBg,
                    borderRadius: 20,
                    padding: 22,
                    alignItems: "center",
                    borderWidth: 1,
                    borderColor: borderCol,
                  }}
                >
                  <Image
                    source={EMPTY_SETTLED_IMG}
                    style={{ width: 150, height: 130, marginBottom: 10 }}
                    resizeMode="contain"
                  />
                  <Text style={{ fontSize: 16, fontFamily: fonts.bold, color: ink }}>
                    Everyone is settled up!
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  {transfers.map((tr, idx) => {
                    const from = memberById[tr.fromId];
                    const to = memberById[tr.toId];
                    return (
                      <View
                        key={`${tr.fromId}_${tr.toId}_${idx}`}
                        style={{
                          backgroundColor: cardBg,
                          borderRadius: 16,
                          padding: 14,
                          borderWidth: 1,
                          borderColor: borderCol,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ fontSize: 14, fontFamily: fonts.semiBold, color: ink }}>
                            {from?.isMe ? "You" : from?.name || "Member"}{" "}
                            <Text style={{ color: inkDim, fontFamily: fonts.medium }}>owes</Text>{" "}
                            {to?.isMe ? "You" : to?.name || "Member"}
                          </Text>
                          <Text style={{ fontSize: 16, fontFamily: fonts.bold, color: APP_GREEN_DARK, marginTop: 2 }}>
                            {formatMoney(tr.amount)}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => handleSettle(tr)}
                          activeOpacity={0.85}
                          style={{
                            backgroundColor: APP_GREEN,
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 999,
                          }}
                        >
                          <Text style={{ fontSize: 12.5, fontFamily: fonts.bold, color: "#081126" }}>
                            Mark Settled
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Per-Member Net Balances */}
            <View>
              <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: inkDim, marginBottom: 8, letterSpacing: 0.5 }}>
                TEAM BALANCES
              </Text>
              <View
                style={{
                  backgroundColor: cardBg,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: borderCol,
                  overflow: "hidden",
                }}
              >
                {allMembers.map((m, idx) => {
                  const bal = round2(net[m.id] || 0);
                  return (
                    <View
                      key={m.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        padding: 13,
                        gap: 12,
                        borderTopWidth: idx === 0 ? 0 : 1,
                        borderTopColor: borderCol,
                      }}
                    >
                      <PlayerAvatar player={{ profilePicture: m.avatar, firstName: m.name }} size={36} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontSize: 14.5, fontFamily: fonts.semiBold, color: ink }} numberOfLines={1}>
                          {m.name} {m.isMe ? "(You)" : ""}
                        </Text>
                        {m.isHost ? (
                          <Text style={{ fontSize: 11.5, fontFamily: fonts.medium, color: APP_GREEN_DARK }}>
                            Host
                          </Text>
                        ) : m.side === "opponent" ? (
                          <Text style={{ fontSize: 11.5, fontFamily: fonts.medium, color: "#D97706" }}>
                            {m.teamLabel || "Opponent"}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        style={{
                          fontSize: 14.5,
                          fontFamily: fonts.bold,
                          color:
                            bal > 0.01 ? APP_GREEN_DARK : bal < -0.01 ? "#DC2626" : inkDim,
                        }}
                      >
                        {bal > 0.01
                          ? `+${formatMoney(bal)}`
                          : bal < -0.01
                            ? `-${formatMoney(bal)}`
                            : "Settled"}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Add Bill Modal */}
      <Modal
        visible={addOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAddOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: T.bg }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 18,
              paddingTop: Platform.OS === "ios" ? 18 : Math.max(insets.top, 16),
              paddingBottom: 14,
              borderBottomWidth: 1,
              borderBottomColor: borderCol,
            }}
          >
            <TouchableOpacity onPress={() => setAddOpen(false)} activeOpacity={0.7}>
              <Text style={{ fontSize: 15, fontFamily: fonts.medium, color: T.textDim }}>Cancel</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: 17, fontFamily: fonts.bold, color: T.text }}>Add Team Bill</Text>
            <TouchableOpacity onPress={handleSaveBill} activeOpacity={0.7}>
              <Text style={{ fontSize: 15, fontFamily: fonts.bold, color: APP_GREEN_DARK }}>Save</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
          >
            {/* Split Scope — prominent at the very top */}
            <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: T.textDim, marginBottom: 8, letterSpacing: 0.5 }}>
              SPLIT WITH
            </Text>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 20 }}>
              {[
                { key: "team", label: "Your Team", icon: "people-outline", count: teamMembers.length },
                { key: "both", label: "Both Teams", icon: "git-compare-outline", count: allMembers.length },
                { key: "opponents", label: "Opponents", icon: "shield-outline", count: opponentMembers.length },
              ].map((opt) => {
                const active = splitScope === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => handleChangeScope(opt.key)}
                    activeOpacity={0.85}
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      paddingHorizontal: 8,
                      borderRadius: 14,
                      backgroundColor: active ? APP_GREEN : cardBg,
                      borderWidth: 1.5,
                      borderColor: active ? APP_GREEN_DARK : borderCol,
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={18}
                      color={active ? "#081126" : T.textDim}
                    />
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontFamily: active ? fonts.bold : fonts.semiBold,
                        color: active ? "#081126" : T.text,
                      }}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        fontFamily: fonts.medium,
                        color: active ? "#14532D" : T.textDim,
                      }}
                    >
                      {opt.count} {opt.count === 1 ? "player" : "players"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Category Chips */}
            <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: T.textDim, marginBottom: 8 }}>
              CATEGORY
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: category === "other" ? 12 : 16 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {CATEGORIES.map((c) => {
                  const active = category === c.key;
                  return (
                    <TouchableOpacity
                      key={c.key}
                      onPress={() => {
                        setCategory(c.key);
                        setFormError("");
                      }}
                      activeOpacity={0.8}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: active ? APP_GREEN : cardBg,
                        borderWidth: 1,
                        borderColor: active ? APP_GREEN : borderCol,
                      }}
                    >
                      <Ionicons name={c.icon} size={15} color={active ? "#081126" : T.textDim} />
                      <Text
                        style={{
                          fontSize: 13,
                          fontFamily: active ? fonts.bold : fonts.medium,
                          color: active ? "#081126" : T.text,
                        }}
                      >
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Custom Title — only shown when "Other" is selected */}
            {category === "other" ? (
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Enter bill title"
                placeholderTextColor={T.textDim}
                autoFocus
                style={{
                  backgroundColor: cardBg,
                  borderWidth: 1,
                  borderColor: borderCol,
                  borderRadius: 14,
                  paddingHorizontal: 14,
                  height: 50,
                  fontSize: 15,
                  fontFamily: fonts.medium,
                  color: T.text,
                  marginBottom: 16,
                }}
              />
            ) : null}

            {/* Amount */}
            <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: T.textDim, marginBottom: 6 }}>
              AMOUNT ({CURRENCY})
            </Text>
            <TextInput
              value={amountText}
              onChangeText={setAmountText}
              placeholder="0"
              placeholderTextColor={T.textDim}
              keyboardType="decimal-pad"
              style={{
                backgroundColor: cardBg,
                borderWidth: 1,
                borderColor: borderCol,
                borderRadius: 14,
                paddingHorizontal: 14,
                height: 54,
                fontSize: 22,
                fontFamily: fonts.bold,
                color: T.text,
                marginBottom: 18,
              }}
            />

            {/* Paid By (Team Members Only) */}
            <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: T.textDim, marginBottom: 8 }}>
              PAID BY (TEAM MEMBERS)
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 18 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {teamMembers.map((m) => {
                  const active = paidById === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => setPaidById(m.id)}
                      activeOpacity={0.8}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: active ? APP_GREEN : cardBg,
                        borderWidth: 1,
                        borderColor: active ? APP_GREEN : borderCol,
                      }}
                    >
                      <PlayerAvatar player={{ profilePicture: m.avatar, firstName: m.name }} size={24} />
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontFamily: active ? fonts.bold : fonts.medium,
                          color: active ? "#081126" : T.text,
                        }}
                      >
                        {m.isMe ? "You" : m.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Split Mode */}
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: T.textDim }}>
                SPLIT BETWEEN ({selectedIds.length}/{scopedMembers.length})
              </Text>
              <TouchableOpacity
                onPress={() =>
                  setSelectedIds(allSelected ? [] : scopedMembers.map((m) => m.id))
                }
                activeOpacity={0.7}
              >
                <Text style={{ fontSize: 12.5, fontFamily: fonts.bold, color: APP_GREEN_DARK }}>
                  {allSelected ? "Clear all" : "Select all"}
                </Text>
              </TouchableOpacity>
            </View>

            <View
              style={{
                flexDirection: "row",
                backgroundColor: mutedBg,
                borderRadius: 12,
                padding: 3,
                marginBottom: 12,
              }}
            >
              {[
                { key: "equal", label: "Equal Split" },
                { key: "custom", label: "Custom Amounts" },
              ].map((m) => {
                const active = splitMode === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => setSplitMode(m.key)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 10,
                      backgroundColor: active ? cardBg : "transparent",
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontFamily: active ? fonts.bold : fonts.medium,
                        color: active ? T.text : T.textDim,
                      }}
                    >
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Team Members Checklist */}
            <View
              style={{
                backgroundColor: cardBg,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: borderCol,
                overflow: "hidden",
              }}
            >
              {scopedMembers.length === 0 ? (
                <View style={{ padding: 18, alignItems: "center" }}>
                  <Text style={{ fontSize: 13.5, fontFamily: fonts.medium, color: T.textDim }}>
                    No opponent players added yet.
                  </Text>
                </View>
              ) : scopedMembers.map((m, idx) => {
                const checked = selectedIds.includes(m.id);
                const equalShare =
                  checked && selectedIds.length > 0 && parsedAmount > 0
                    ? round2(parsedAmount / selectedIds.length)
                    : 0;
                return (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => toggleMember(m.id)}
                    activeOpacity={0.75}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      padding: 12,
                      gap: 12,
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: borderCol,
                    }}
                  >
                    <Ionicons
                      name={checked ? "checkbox" : "square-outline"}
                      size={22}
                      color={checked ? APP_GREEN_DARK : T.textDim}
                    />
                    <PlayerAvatar player={{ profilePicture: m.avatar, firstName: m.name }} size={32} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 14, fontFamily: fonts.semiBold, color: T.text }} numberOfLines={1}>
                        {m.name} {m.isMe ? "(You)" : ""}
                      </Text>
                      {m.isHost ? (
                        <Text style={{ fontSize: 11, fontFamily: fonts.medium, color: APP_GREEN_DARK }}>
                          Host
                        </Text>
                      ) : m.side === "opponent" ? (
                        <Text style={{ fontSize: 11, fontFamily: fonts.medium, color: "#D97706" }}>
                          {m.teamLabel || "Opponent"}
                        </Text>
                      ) : null}
                    </View>
                    {splitMode === "equal" ? (
                      <Text style={{ fontSize: 13.5, fontFamily: fonts.bold, color: checked ? T.text : T.textDim }}>
                        {checked ? formatMoney(equalShare) : "—"}
                      </Text>
                    ) : checked ? (
                      <TextInput
                        value={customAmounts[m.id] ?? ""}
                        onChangeText={(val) =>
                          setCustomAmounts((prev) => ({ ...prev, [m.id]: val }))
                        }
                        placeholder="0"
                        placeholderTextColor={T.textDim}
                        keyboardType="decimal-pad"
                        style={{
                          width: 82,
                          height: 36,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: borderCol,
                          paddingHorizontal: 10,
                          textAlign: "right",
                          fontSize: 14,
                          fontFamily: fonts.bold,
                          color: T.text,
                          backgroundColor: T.bg,
                        }}
                      />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {splitMode === "custom" && parsedAmount > 0 ? (
              <Text
                style={{
                  marginTop: 10,
                  fontSize: 12.5,
                  fontFamily: fonts.semiBold,
                  textAlign: "right",
                  color: Math.abs(customSum - parsedAmount) <= 0.05 ? APP_GREEN_DARK : "#DC2626",
                }}
              >
                Allocated {formatMoney(customSum)} of {formatMoney(parsedAmount)}
              </Text>
            ) : null}

            {formError ? (
              <Text
                style={{
                  marginTop: 14,
                  fontSize: 13,
                  fontFamily: fonts.semiBold,
                  color: "#DC2626",
                  textAlign: "center",
                }}
              >
                {formError}
              </Text>
            ) : null}

            <TouchableOpacity
              onPress={handleSaveBill}
              disabled={savingBill}
              activeOpacity={0.85}
              style={{
                marginTop: 22,
                height: 52,
                borderRadius: 16,
                backgroundColor: APP_GREEN,
                alignItems: "center",
                justifyContent: "center",
                opacity: savingBill ? 0.8 : 1,
              }}
            >
              {savingBill ? (
                <IosSpinner size={20} color="#081126" />
              ) : (
                <Text style={{ fontSize: 16, fontFamily: fonts.oswaldBold, color: "#081126", letterSpacing: 0.4 }}>
                  SAVE BILL
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Bill Detail Modal */}
      <Modal
        visible={Boolean(activeBill)}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveBill(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.5)",
            justifyContent: "flex-end",
          }}
        >
          <View
            style={{
              backgroundColor: cardBg,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: Math.max(insets.bottom, 20) + 8,
            }}
          >
            {activeBill ? (
              <>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontSize: 18, fontFamily: FONT.bodyBold, color: T.text }}>
                    {activeBill.title}
                  </Text>
                  <TouchableOpacity onPress={() => setActiveBill(null)}>
                    <Ionicons name="close" size={22} color={T.textDim} />
                  </TouchableOpacity>
                </View>

                <Text style={{ fontSize: 28, fontFamily: fonts.oswaldBold, color: T.text, marginTop: 6 }}>
                  {formatMoney(activeBill.amount)}
                </Text>
                <Text style={{ fontSize: 13, fontFamily: fonts.medium, color: T.textDim, marginBottom: 16 }}>
                  Paid by {memberById[activeBill.paidById]?.isMe ? "You" : memberById[activeBill.paidById]?.name || "Member"} •{" "}
                  {formatShortDate(activeBill.createdAt)}
                </Text>

                <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: T.textDim, marginBottom: 8 }}>
                  SPLIT BREAKDOWN
                </Text>
                <View style={{ gap: 8, marginBottom: 18 }}>
                  {(activeBill.shares || []).map((s) => {
                    const m = memberById[s.memberId];
                    return (
                      <View
                        key={s.memberId}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={{ fontSize: 14, fontFamily: fonts.medium, color: T.text }}>
                          {m?.isMe ? "You" : m?.name || "Member"}
                        </Text>
                        <Text style={{ fontSize: 14, fontFamily: fonts.bold, color: T.text }}>
                          {formatMoney(s.amount)}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {(isOwner || activeBill.paidById === myId) ? (
                  <TouchableOpacity
                    onPress={() => handleDeleteBill(activeBill)}
                    activeOpacity={0.85}
                    style={{
                      height: 46,
                      borderRadius: 14,
                      backgroundColor: isDark ? "rgba(239,68,68,0.16)" : "#FEE2E2",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontSize: 14.5, fontFamily: fonts.bold, color: "#DC2626" }}>
                      Delete Bill
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}
