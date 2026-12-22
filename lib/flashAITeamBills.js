import AsyncStorage from "@react-native-async-storage/async-storage";
import { getPlayersByTeamAPI } from "@/services/PlayerApi";
import { extractPlayersFromApiResponse } from "@/lib/playerRoster";
import { emitAIRefresh } from "@/lib/aiEvents";

const billsStorageKey = (teamId) => `team_bills_v1:${String(teamId || "")}`;
const retiredStorageKey = (teamId) => `team_retired_v1:${String(teamId || "")}`;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Saves an expense into a team's local Bill tab storage (`team_bills_v1:<teamId>`),
 * using the same shape and equal-split rounding as `BillTab.jsx`.
 */
export async function saveTeamExpense({ teamId, title, amount, category = "other", myUserId }) {
  const id = String(teamId || "").trim();
  const parsedAmount = round2(amount);
  if (!id || !(parsedAmount > 0)) return null;

  const [rawBills, rawRetired, rosterRes] = await Promise.all([
    AsyncStorage.getItem(billsStorageKey(id)).catch(() => null),
    AsyncStorage.getItem(retiredStorageKey(id)).catch(() => null),
    getPlayersByTeamAPI(id).catch(() => null),
  ]);

  let retiredSet = new Set();
  if (rawRetired) {
    try {
      const parsed = JSON.parse(rawRetired);
      if (Array.isArray(parsed)) retiredSet = new Set(parsed.map(String));
    } catch {}
  }

  const memberIds = [];
  const seen = new Set();
  const addMember = (mid) => {
    const s = String(mid || "").trim();
    if (!s || seen.has(s)) return;
    seen.add(s);
    memberIds.push(s);
  };

  if (myUserId) addMember(myUserId);
  const players = extractPlayersFromApiResponse(rosterRes);
  for (const p of players) {
    const pId = String(p?.userId || p?._id || p?.id || "");
    if (!pId) continue;
    if (retiredSet.has(String(p?._id || p?.id || "")) || retiredSet.has(pId)) continue;
    const isExplicitPending =
      p?.invitationStatus === "pending" &&
      !p?.invitationAcceptedAt &&
      !p?.isAccepted &&
      Boolean(p?.email || p?.phone || p?.phoneNumber);
    if (isExplicitPending) continue;
    addMember(pId);
  }

  const paidById = String(myUserId || memberIds[0] || "");
  if (!memberIds.length && paidById) memberIds.push(paidById);

  const each = round2(parsedAmount / Math.max(memberIds.length, 1));
  let remaining = parsedAmount;
  const shares = memberIds.map((memberId, idx) => {
    const amt = idx === memberIds.length - 1 ? round2(remaining) : each;
    remaining = round2(remaining - amt);
    return { memberId, amount: amt };
  });

  const cat = ["court", "equipment", "snacks", "other"].includes(category) ? category : "other";
  const newBill = {
    id: `bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: String(title || "").trim() || (cat === "other" ? "Expense" : cat[0].toUpperCase() + cat.slice(1)),
    amount: parsedAmount,
    category: cat,
    paidById,
    splitMode: "equal",
    shares,
    createdAt: new Date().toISOString(),
  };

  let existing = { bills: [], settlements: [] };
  if (rawBills) {
    try {
      const parsed = JSON.parse(rawBills);
      existing = {
        bills: Array.isArray(parsed?.bills) ? parsed.bills : [],
        settlements: Array.isArray(parsed?.settlements) ? parsed.settlements : [],
      };
    } catch {}
  }

  await AsyncStorage.setItem(
    billsStorageKey(id),
    JSON.stringify({ bills: [newBill, ...existing.bills], settlements: existing.settlements }),
  );
  emitAIRefresh(["bills", "teams"]);
  return newBill;
}
