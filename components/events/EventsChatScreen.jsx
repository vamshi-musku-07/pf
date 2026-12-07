import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { LUMA } from "@/components/events/EventsHome";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import {
  archiveDmConversationAPI,
  getDmMessagesAPI,
  markDmReadAPI,
  sendDmMessageAPI,
  unarchiveDmConversationAPI,
} from "@/services/EventsDmApi";

const FONT = {
  heading: fonts.oswaldSemiBold,
  body: fonts.regular,
  bodyBold: fonts.semiBold,
};

const msgId = (m) => String(m?.id || m?._id || "");
const msgBody = (m) => String(m?.body || "").trim();
const msgSender = (m) => String(m?.senderId || "");
const msgTime = (m) => Number(new Date(m?.createdAt || 0));

/**
 * Merge an incoming server/socket message into the list the way WhatsApp /
 * Instagram do: replace matching optimistic bubble, never append a duplicate.
 */
function mergeIncoming(list, incoming) {
  if (!incoming) return list;
  const incomingId = msgId(incoming);
  if (incomingId) {
    const existingIndex = list.findIndex((m) => msgId(m) === incomingId);
    if (existingIndex >= 0) {
      const next = [...list];
      next[existingIndex] = { ...incoming, _optimistic: false };
      return next;
    }
  }

  const incomingSender = msgSender(incoming);
  const incomingText = msgBody(incoming);
  const incomingCreatedAt = msgTime(incoming) || Date.now();

  const optimisticIndex = list.findIndex((m) => {
    if (!m?._optimistic) return false;
    if (msgSender(m) !== incomingSender) return false;
    if (msgBody(m) !== incomingText) return false;
    const created = msgTime(m);
    return !created || Math.abs(incomingCreatedAt - created) < 20000;
  });

  if (optimisticIndex >= 0) {
    const next = [...list];
    next[optimisticIndex] = { ...incoming, _optimistic: false, clientId: list[optimisticIndex].clientId };
    return next;
  }

  return [...list, { ...incoming, _optimistic: false }];
}

function Bubble({ item, isMine }) {
  return (
    <View
      style={{
        maxWidth: "78%",
        marginBottom: 8,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 16,
        alignSelf: isMine ? "flex-end" : "flex-start",
        backgroundColor: isMine ? LUMA.accent : LUMA.surfaceAlt,
        borderBottomRightRadius: isMine ? 4 : 16,
        borderBottomLeftRadius: isMine ? 16 : 4,
        opacity: item._optimistic ? 0.75 : 1,
      }}
    >
      <Text
        style={{
          color: isMine ? "#fff" : LUMA.text,
          fontFamily: FONT.body,
          fontSize: 15,
          lineHeight: 20,
        }}
      >
        {item.body}
      </Text>
    </View>
  );
}

export default function EventsChatScreen({
  visible,
  conversation,
  currentUserId,
  currentUserName,
  onClose,
  onConversationUpdated,
  socket,
}) {
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [archived, setArchived] = useState(!!conversation?.archived);
  const listRef = useRef(null);
  const sendingLockRef = useRef(false);
  const atBottomRef = useRef(true);
  const conversationId = conversation?.id;
  const me = String(currentUserId || "");

  const composerPad = keyboardInset > 0 ? 8 : Math.max(insets.bottom, 10);

  const scrollToEnd = useCallback((animated = true) => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd?.({ animated });
    });
  }, []);

  const loadMessages = useCallback(async () => {
    if (!conversationId) return;
    setLoading(true);
    try {
      const res = await getDmMessagesAPI(conversationId);
      setMessages((res?.messages || []).map((m) => ({ ...m, _optimistic: false })));
      if (res?.conversation) {
        setArchived(!!res.conversation.archived);
        onConversationUpdated?.(res.conversation);
      }
      const readRes = await markDmReadAPI(conversationId).catch(() => null);
      if (readRes?.conversation) {
        onConversationUpdated?.({ ...readRes.conversation, unread: false });
      } else if (res?.conversation) {
        onConversationUpdated?.({ ...res.conversation, unread: false });
      }
      atBottomRef.current = true;
      setTimeout(() => scrollToEnd(false), 50);
    } catch {
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [conversationId, onConversationUpdated, scrollToEnd]);

  useEffect(() => {
    if (!visible || !conversationId) return undefined;
    setDraft("");
    setMenuOpen(false);
    setArchived(!!conversation?.archived);
    loadMessages();
    return undefined;
  }, [visible, conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!visible || !conversationId || !socket) return undefined;

    socket.emit("join-dm", conversationId);

    const onNew = (payload) => {
      if (String(payload?.conversationId) !== String(conversationId)) return;
      // Ignore self-echo if server still sends excludeUserId
      if (payload?.excludeUserId && String(payload.excludeUserId) === me) return;
      const msg = payload?.message;
      if (!msg) return;
      // If this is our own message, reconcile optimistic — never blindly append
      setMessages((prev) => mergeIncoming(prev, msg));
      if (msgSender(msg) !== me) {
        markDmReadAPI(conversationId).catch(() => {});
      }
      if (atBottomRef.current) scrollToEnd(true);
    };

    socket.on("new-dm", onNew);
    return () => {
      socket.off("new-dm", onNew);
      socket.emit("leave-dm", conversationId);
    };
  }, [visible, conversationId, socket, me, scrollToEnd]);

  // Keep composer glued above keyboard; nudge list so last bubble stays visible
  useEffect(() => {
    if (!visible) return;
    if (keyboardInset > 0 && atBottomRef.current) {
      scrollToEnd(true);
    }
  }, [keyboardInset, visible, scrollToEnd]);

  const send = useCallback(async () => {
    const body = draft.trim();
    if (!body || !conversationId || sendingLockRef.current) return;

    sendingLockRef.current = true;
    setSending(true);
    setDraft("");

    const clientId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const optimistic = {
      id: clientId,
      clientId,
      conversationId,
      senderId: me,
      senderName: currentUserName || "",
      body,
      createdAt: new Date().toISOString(),
      _optimistic: true,
    };

    setMessages((prev) => [...prev, optimistic]);
    atBottomRef.current = true;
    scrollToEnd(true);

    try {
      const res = await sendDmMessageAPI(conversationId, body, currentUserName);
      const real = res?.message;
      if (real) {
        setMessages((prev) => mergeIncoming(prev, real));
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.clientId === clientId ? { ...m, _optimistic: false } : m))
        );
      }
      if (res?.conversation) onConversationUpdated?.(res.conversation);
    } catch {
      setMessages((prev) => prev.filter((m) => m.clientId !== clientId));
      setDraft(body);
    } finally {
      sendingLockRef.current = false;
      setSending(false);
    }
  }, [draft, conversationId, me, currentUserName, onConversationUpdated, scrollToEnd]);

  const toggleArchive = async () => {
    if (!conversationId) return;
    setMenuOpen(false);
    try {
      const res = archived
        ? await unarchiveDmConversationAPI(conversationId)
        : await archiveDmConversationAPI(conversationId);
      const next = !!res?.conversation?.archived;
      setArchived(next);
      if (res?.conversation) onConversationUpdated?.(res.conversation);
      if (next) onClose?.();
    } catch {
      /* ignore */
    }
  };

  const onScroll = useCallback((event) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
    atBottomRef.current = distanceFromBottom < 80;
  }, []);

  const keyExtractor = useCallback((item) => item.clientId || msgId(item), []);

  const renderItem = useCallback(
    ({ item }) => <Bubble item={item} isMine={msgSender(item) === me} />,
    [me]
  );

  const listHeader = useMemo(
    () =>
      !loading && messages.length === 0 ? (
        <View style={{ paddingTop: 80, paddingHorizontal: 24, alignItems: "center" }}>
          <Text style={{ color: LUMA.textDim, fontFamily: FONT.body, textAlign: "center" }}>
            Say hi — be the first to message.
          </Text>
        </View>
      ) : null,
    [loading, messages.length]
  );

  if (!visible || !conversation) return null;

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      presentationStyle="fullScreen"
    >
      {/* Lift the whole chat chrome by keyboard height — same pattern as team MessagesTab */}
      <View
        style={{
          flex: 1,
          backgroundColor: LUMA.bg,
          marginBottom: keyboardInset,
        }}
      >
        <View
          style={{
            paddingTop: Math.max(insets.top, 8),
            paddingHorizontal: 12,
            paddingBottom: 10,
            flexDirection: "row",
            alignItems: "center",
            borderBottomWidth: 1,
            borderBottomColor: "rgba(255,255,255,0.08)",
            zIndex: 2,
          }}
        >
          <TouchableOpacity onPress={onClose} hitSlop={10} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={24} color={LUMA.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 4 }}>
            <Text
              style={{ color: LUMA.text, fontFamily: FONT.heading, fontSize: 18 }}
              numberOfLines={1}
            >
              {conversation.name || "Chat"}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setMenuOpen((v) => !v)}
            hitSlop={10}
            style={{ padding: 6 }}
          >
            <Ionicons name="ellipsis-horizontal" size={22} color={LUMA.text} />
          </TouchableOpacity>
        </View>

        {menuOpen ? (
          <View
            style={{
              position: "absolute",
              top: Math.max(insets.top, 8) + 48,
              right: 12,
              zIndex: 30,
              backgroundColor: LUMA.surfaceAlt,
              borderRadius: 12,
              paddingVertical: 6,
              minWidth: 160,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.1)",
            }}
          >
            <Pressable onPress={toggleArchive} style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
              <Text style={{ color: LUMA.text, fontFamily: FONT.bodyBold, fontSize: 14 }}>
                {archived ? "Unarchive" : "Archive"}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {menuOpen ? (
          <Pressable
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 25 }}
            onPress={() => setMenuOpen(false)}
          />
        ) : null}

        {loading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator color={LUMA.accent} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            ListHeaderComponent={listHeader}
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingTop: 12,
              paddingBottom: 12,
              flexGrow: 1,
              justifyContent: messages.length === 0 ? "flex-start" : "flex-end",
            }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onScroll={onScroll}
            scrollEventThrottle={16}
            onContentSizeChange={() => {
              if (atBottomRef.current) scrollToEnd(false);
            }}
            maintainVisibleContentPosition={{
              minIndexForVisible: 0,
            }}
          />
        )}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            paddingHorizontal: 12,
            paddingTop: 8,
            paddingBottom: composerPad,
            borderTopWidth: 1,
            borderTopColor: "rgba(255,255,255,0.08)",
            backgroundColor: LUMA.bg,
            gap: 8,
          }}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Message…"
            placeholderTextColor={LUMA.textFaint || "#6B6B70"}
            style={{
              flex: 1,
              minHeight: 42,
              maxHeight: 120,
              borderRadius: 21,
              paddingHorizontal: 16,
              paddingVertical: 10,
              backgroundColor: LUMA.surfaceAlt,
              color: LUMA.text,
              fontFamily: FONT.body,
              fontSize: 15,
            }}
            multiline
            blurOnSubmit={false}
            onFocus={() => {
              atBottomRef.current = true;
              scrollToEnd(true);
            }}
            onSubmitEditing={() => {
              if (draft.trim()) send();
            }}
          />
          <TouchableOpacity
            onPress={send}
            disabled={!draft.trim() || sending}
            activeOpacity={0.85}
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              backgroundColor: draft.trim() ? LUMA.accent : LUMA.surfaceAlt,
              alignItems: "center",
              justifyContent: "center",
              opacity: sending ? 0.7 : 1,
            }}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="send" size={18} color="#fff" />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
