import { ActivityIndicator, Image, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FONT } from "@/app/team/teamTypography";
import { LIME, NAVY, expiresLabel, teamLogoSource, timeAgo, whenLabel } from "./opponentUi";

const STATUS_CHIP = {
  pending: { label: "Pending", bg: "#FEF3C7", fg: "#92400E" },
  accepted: { label: "Accepted", bg: "#DCFCE7", fg: "#166534" },
  declined: { label: "Declined", bg: "#FEE2E2", fg: "#991B1B" },
  cancelled: { label: "Cancelled", bg: "#F3F4F6", fg: "#4B5563" },
  expired: { label: "Expired", bg: "#F3F4F6", fg: "#4B5563" },
};

function Meta({ icon, children, color }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 }}>
      <Ionicons name={icon} size={13} color={color} />
      <Text style={{ fontFamily: FONT.body, fontSize: 12, color, flex: 1 }} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** A received or sent challenge: who, message, proposed time/venue, and the actions for its state. */
export default function OpponentRequestCard({ request, busy, onAccept, onDecline, onCancel, isDark, T }) {
  const incoming = request.direction === "incoming";
  const team = request.team || {};
  const chip = STATUS_CHIP[request.status] || STATUS_CHIP.pending;
  const dim = isDark ? T.textDim : "#6B7280";
  const pending = request.status === "pending";

  return (
    <View
      style={{
        backgroundColor: isDark ? T.surface : "#FFFFFF",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: incoming && pending ? (isDark ? "rgba(154,234,98,0.45)" : "#C9F2AA") : isDark ? T.border : "#EEF0F2",
        padding: 14,
        marginBottom: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#000", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <Image source={teamLogoSource(team)} style={{ width: 38, height: 38 }} resizeMode="contain" />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ fontFamily: FONT.bodyBold, fontSize: 15, color: isDark ? T.text : "#111827" }} numberOfLines={1}>
            {team.teamName || "A team"}
          </Text>
          <Text style={{ fontFamily: FONT.body, fontSize: 12, color: dim }} numberOfLines={1}>
            {[team.location, team.playerCount ? `${team.playerCount} players` : null].filter(Boolean).join(" · ") || team.sport || ""}
          </Text>
        </View>
        {incoming && pending ? (
          <Text style={{ fontFamily: FONT.body, fontSize: 11, color: isDark ? T.textMuted : "#9CA3AF" }}>{timeAgo(request.createdAt)}</Text>
        ) : (
          <View style={{ backgroundColor: chip.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ fontFamily: FONT.bodyBold, fontSize: 11, color: chip.fg }}>{chip.label}</Text>
          </View>
        )}
      </View>

      {request.message ? (
        <View style={{ backgroundColor: isDark ? T.surfaceAlt : "#F7F8F5", borderRadius: 12, padding: 10, marginTop: 10 }}>
          <Text style={{ fontFamily: FONT.body, fontSize: 13, color: isDark ? T.text : "#1F2937" }}>“{request.message}”</Text>
        </View>
      ) : null}

      {request.proposedAt ? <Meta icon="calendar-outline" color={dim}>{whenLabel(request.proposedAt)}</Meta> : null}
      {request.venue ? <Meta icon="location-outline" color={dim}>{request.venue}</Meta> : null}
      {request.source === "post" ? <Meta icon="megaphone-outline" color={dim}>Replied to your opponent post</Meta> : null}
      {pending ? <Meta icon="hourglass-outline" color={isDark ? T.textMuted : "#9CA3AF"}>{expiresLabel(request.expiresAt)}</Meta> : null}

      {pending ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          {incoming ? (
            <>
              <TouchableOpacity
                onPress={onDecline}
                disabled={!!busy}
                accessibilityRole="button"
                accessibilityLabel={`Decline challenge from ${team.teamName}`}
                style={{ flex: 1, borderRadius: 12, paddingVertical: 11, alignItems: "center", borderWidth: 1, borderColor: isDark ? T.border : "#E5E7EB" }}
              >
                {busy === "decline" ? <ActivityIndicator color={dim} /> : <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.text : "#374151" }}>Decline</Text>}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onAccept}
                disabled={!!busy}
                accessibilityRole="button"
                accessibilityLabel={`Accept challenge from ${team.teamName}`}
                style={{ flex: 1.4, borderRadius: 12, paddingVertical: 11, alignItems: "center", backgroundColor: LIME, flexDirection: "row", justifyContent: "center", gap: 6 }}
              >
                {busy === "accept" ? <ActivityIndicator color={NAVY} /> : <Ionicons name="checkmark" size={16} color={NAVY} />}
                <Text style={{ fontFamily: FONT.bodyBold, color: NAVY }}>Accept</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              onPress={onCancel}
              disabled={!!busy}
              accessibilityRole="button"
              style={{ flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: "center", borderWidth: 1, borderColor: isDark ? T.border : "#E5E7EB" }}
            >
              {busy === "cancel" ? <ActivityIndicator color={dim} /> : <Text style={{ fontFamily: FONT.bodySemi, color: isDark ? T.text : "#374151" }}>Cancel challenge</Text>}
            </TouchableOpacity>
          )}
        </View>
      ) : null}
    </View>
  );
}
