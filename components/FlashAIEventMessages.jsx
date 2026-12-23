import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { initialsOf, timeAgo } from "@/lib/flashAIEvents";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00A35C";
const RED = "#DC2626";

const AVATAR_TINTS = ["#FDE7D9", "#E3F0FF", "#E7F8EE", "#F3E8FF", "#FFF4CC", "#FFE4EC"];
const tintFor = (name = "") => AVATAR_TINTS[[...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TINTS.length];

function Avatar({ name, uri, size = 38 }) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[style, { backgroundColor: "#EEE" }]} contentFit="cover" />;
  return (
    <View style={[style, { backgroundColor: tintFor(name), alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ color: INK, fontSize: size * 0.36, fontFamily: fonts.bold }}>{initialsOf(name)}</Text>
    </View>
  );
}

/** Latest event conversations. Tap one to read it here. */
export function FlashAIEventInbox({ list, onOpenThread, onSeeAll }) {
  const conversations = list?.conversations || [];
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="chatbubbles" size={15} color={INK} />
          <Text style={styles.headerText}>{list?.unread ? `${list.unread} unread conversation${list.unread === 1 ? "" : "s"}` : "Event messages"}</Text>
        </View>
      </View>
      {conversations.map((c) => (
        <TouchableOpacity
          key={c.id}
          style={[styles.convRow, c.unread && styles.rowUnread]}
          activeOpacity={0.8}
          onPress={() => onOpenThread?.(c)}
          accessibilityRole="button"
          accessibilityLabel={`${c.unread ? "Unread. " : ""}Conversation with ${c.name}. ${c.preview || ""}`}
        >
          <Avatar name={c.name} uri={c.avatar} />
          <View style={{ flex: 1 }}>
            <View style={styles.convTop}>
              <Text style={[styles.convName, c.unread && styles.bold]} numberOfLines={1}>{c.name}</Text>
              <Text style={styles.convTime}>{timeAgo(c.lastMessageAt)}</Text>
            </View>
            <Text style={[styles.convPreview, c.unread && styles.previewUnread]} numberOfLines={1}>
              {c.outgoing ? "You: " : ""}{c.preview || "No messages yet"}
            </Text>
          </View>
          {c.unread ? <View style={styles.dot} /> : null}
        </TouchableOpacity>
      ))}
      <TouchableOpacity style={styles.footer} onPress={onSeeAll} accessibilityRole="button">
        <Text style={styles.footerText}>Open Messages</Text>
        <Ionicons name="chevron-forward" size={14} color={INK} />
      </TouchableOpacity>
    </View>
  );
}

/** One conversation's recent messages with a reply box, sent exactly like the Messages screen. */
export function FlashAIEventThread({ thread, onSend, onOpenChat }) {
  const [draft, setDraft] = useState("");
  const conv = thread?.conversation || {};
  const messages = thread?.messages || [];
  const sending = messages.some((m) => m.status === "sending");

  const send = () => {
    const body = draft.trim();
    if (!body || sending) return;
    setDraft("");
    onSend?.(body);
  };

  return (
    <View style={styles.card}>
      <TouchableOpacity style={styles.threadHeader} onPress={() => onOpenChat?.(conv)} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`Open chat with ${conv.name}`}>
        <Avatar name={conv.name} uri={conv.avatar} size={32} />
        <Text style={styles.threadName} numberOfLines={1}>{conv.name || "Chat"}</Text>
        <Ionicons name="open-outline" size={15} color={MUTED} />
      </TouchableOpacity>
      <View style={styles.thread}>
        {messages.length ? (
          messages.map((m, i) => {
            const prev = messages[i - 1];
            const grouped = prev && prev.mine === m.mine;
            return (
              <View key={m.id || `${i}`} style={[styles.bubbleRow, m.mine ? styles.mineRow : styles.theirRow, grouped && { marginTop: 2 }]}>
                <View style={[styles.bubble, m.mine ? styles.mine : styles.theirs, m.status === "failed" && styles.failed]}>
                  <Text style={[styles.bubbleText, m.mine && styles.mineText]}>{m.body}</Text>
                </View>
                <Text style={[styles.bubbleMeta, m.mine && { textAlign: "right" }]}>
                  {m.status === "sending" ? "Sending…" : m.status === "failed" ? "Not sent" : timeAgo(m.createdAt)}
                </Text>
              </View>
            );
          })
        ) : (
          <Text style={styles.emptyThread}>No messages yet. Say hi!</Text>
        )}
      </View>
      <View style={styles.replyBar}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={`Reply to ${String(conv.name || "them").split(" ")[0]}…`}
          placeholderTextColor="#A1A19C"
          style={styles.replyInput}
          multiline
          maxLength={1000}
          onSubmitEditing={send}
          blurOnSubmit
          returnKeyType="send"
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!draft.trim() || sending) && { opacity: 0.4 }]}
          disabled={!draft.trim() || sending}
          onPress={send}
          accessibilityRole="button"
          accessibilityLabel="Send reply"
        >
          {sending ? <ActivityIndicator size="small" color="#FFF" /> : <Ionicons name="arrow-up" size={17} color="#FFF" />}
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Receipt for a reply Flash sent on the user's behalf. */
export function FlashAIEventSent({ sent, onRetry, onOpenChat }) {
  if (!sent) return null;
  return (
    <View style={[styles.card, styles.sentCard]}>
      <View style={styles.sentTop}>
        <Avatar name={sent.name} uri={sent.avatar} size={26} />
        <Text style={styles.sentTo} numberOfLines={1}>To {sent.name}</Text>
        {sent.status === "sending" ? (
          <ActivityIndicator size="small" color={MUTED} />
        ) : sent.status === "sent" ? (
          <View style={styles.sentOk}>
            <Ionicons name="checkmark-done" size={14} color={GREEN} />
            <Text style={styles.sentOkText}>Sent</Text>
          </View>
        ) : (
          <TouchableOpacity onPress={onRetry} hitSlop={8} style={styles.sentOk} accessibilityRole="button">
            <Ionicons name="refresh" size={13} color={RED} />
            <Text style={[styles.sentOkText, { color: RED }]}>Retry</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={[styles.bubble, styles.mine, { alignSelf: "flex-end", marginTop: 8 }]}>
        <Text style={[styles.bubbleText, styles.mineText]}>{sent.body}</Text>
      </View>
      {sent.status === "failed" && sent.error ? <Text style={styles.sentError}>{sent.error}</Text> : null}
      {sent.status === "sent" ? (
        <TouchableOpacity onPress={() => onOpenChat?.({ id: sent.conversationId, name: sent.name, avatar: sent.avatar })} style={styles.sentLink} accessibilityRole="button">
          <Text style={styles.sentLinkText}>Open conversation</Text>
          <Ionicons name="chevron-forward" size={12} color={INK} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 10, width: "100%", borderRadius: 18, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: LINE, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 7 },
  headerText: { color: INK, fontSize: 13, fontFamily: fonts.bold },
  convRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  rowUnread: { backgroundColor: "#F6FBF8" },
  convTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  convName: { flexShrink: 1, color: INK, fontSize: 13, fontFamily: fonts.semiBold },
  bold: { fontFamily: fonts.bold },
  convTime: { color: MUTED, fontSize: 11, fontFamily: fonts.regular },
  convPreview: { color: MUTED, fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  previewUnread: { color: INK, fontFamily: fonts.medium },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: GREEN },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  footerText: { color: INK, fontSize: 12, fontFamily: fonts.semiBold },
  threadHeader: { flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  threadName: { flex: 1, color: INK, fontSize: 14, fontFamily: fonts.bold },
  thread: { paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#FAFAF8" },
  bubbleRow: { marginTop: 8, maxWidth: "82%" },
  mineRow: { alignSelf: "flex-end" },
  theirRow: { alignSelf: "flex-start" },
  bubble: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { backgroundColor: INK, borderBottomRightRadius: 5 },
  theirs: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: LINE, borderBottomLeftRadius: 5 },
  failed: { opacity: 0.55 },
  bubbleText: { color: INK, fontSize: 13, lineHeight: 18, fontFamily: fonts.regular },
  mineText: { color: "#FFF" },
  bubbleMeta: { color: "#A1A19C", fontSize: 10, fontFamily: fonts.regular, marginTop: 2, marginHorizontal: 4 },
  emptyThread: { color: MUTED, fontSize: 12, fontFamily: fonts.regular, textAlign: "center", paddingVertical: 8 },
  replyBar: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  replyInput: { flex: 1, minHeight: 38, maxHeight: 100, borderRadius: 19, backgroundColor: "#F4F4F1", paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9, color: INK, fontSize: 13, fontFamily: fonts.regular },
  sendBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: INK, alignItems: "center", justifyContent: "center" },
  sentCard: { padding: 12 },
  sentTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  sentTo: { flex: 1, color: INK, fontSize: 13, fontFamily: fonts.semiBold },
  sentOk: { flexDirection: "row", alignItems: "center", gap: 3 },
  sentOkText: { color: GREEN, fontSize: 12, fontFamily: fonts.semiBold },
  sentError: { color: RED, fontSize: 11, fontFamily: fonts.regular, marginTop: 6, textAlign: "right" },
  sentLink: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-end", marginTop: 8 },
  sentLinkText: { color: INK, fontSize: 12, fontFamily: fonts.semiBold },
});
