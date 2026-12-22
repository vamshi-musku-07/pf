import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { AudioModule, useAudioRecorder, RecordingPresets } from "expo-audio";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { io } from "socket.io-client";
import { MESSAGE_API_URL } from "@/config/api";
import { getAccessToken } from "@/lib/tokenStorage";
import {
  createMessageAPI,
  deleteMessageAPI,
  getTeamMessagesAPI,
  toggleMessageReactionAPI,
  updateMessageAPI,
  uploadMediaAPI,
} from "@/services/MessageApi";
import { buildMessageUploadFormData } from "@/lib/messageMediaUpload";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import { buildReplyPreviewFromMessage } from "@/lib/messageReplyPreview";
import { DEFAULT_QUICK_REACTION_KEY } from "@/constants/messageReactions";
import TelegramReactionPicker from "@/components/messages/TelegramReactionPicker";
import MessageReactionsRow from "@/components/messages/MessageReactionsRow";
import ReactionBurstOverlay from "@/components/messages/ReactionBurstOverlay";
import SwipeToReply from "@/components/messages/SwipeToReply";
import ReplyQuote from "@/components/messages/ReplyQuote";
import ChatImageAttachment from "@/components/messages/ChatImageAttachment";
import VoiceMessagePlayer from "@/components/messages/VoiceMessagePlayer";
import AttachmentPreviewThumb from "@/components/messages/AttachmentPreviewThumb";
import { ImageViewerModal, VideoPlayerModal } from "@/components/messages/ChatMediaViewer";

const HEADER_BG = "#1E333E";
const ACCENT_GREEN = "#00B665";
const LIME = "#9AEA62";
const DEFAULT_PROFILE_IMAGE = require("../assets/images/default_profile.webp");
const GIPHY_API_KEY = process.env.EXPO_PUBLIC_GIPHY_API_KEY || "";

const QUICK_REPLIES = [
  "On my way!",
  "Reached the court",
  "Running 5 mins late",
  "Who's bringing gear?",
];

const WELCOME_ID = "system-welcome";

/** Shared room id for a court booking; host and joined players use the host's booking id. */
function courtChatIdFor(bookingId) {
  const safe = String(bookingId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
  return safe ? `court-${safe}` : "";
}

const messageIdOf = (m) => String(m?._id || m?.id || "");

function senderIdOf(msg) {
  const s = msg?.senderId;
  if (s && typeof s === "object") return String(s._id || s.id || "");
  return String(s || msg?.sender?._id || "");
}

function extractMessageList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data?.messages)) return res.data.messages;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.messages)) return res.messages;
  return [];
}

/**
 * Adds a server/socket message once: skips known ids and swaps out the
 * matching optimistic "temp_" entry so the sender never sees a duplicate.
 */
function mergeIncomingMessage(list, incoming) {
  const id = messageIdOf(incoming);
  if (!id || list.some((m) => messageIdOf(m) === id)) return list;
  const text = String(incoming?.message || "").trim();
  const sender = senderIdOf(incoming);
  const atCount = Array.isArray(incoming?.attachments) ? incoming.attachments.length : 0;
  const atMs = Date.parse(incoming?.createdAt || "") || Date.now();
  const tempIndex = list.findIndex(
    (m) =>
      m?._isOptimistic &&
      senderIdOf(m) === sender &&
      String(m?.message || "").trim() === text &&
      (Array.isArray(m?.attachments) ? m.attachments.length : 0) === atCount &&
      Math.abs((Date.parse(m?.createdAt || "") || 0) - atMs) < 15000,
  );
  if (tempIndex >= 0) {
    const next = [...list];
    next[tempIndex] = incoming;
    return next;
  }
  return [...list, incoming];
}

function formatClock(ts) {
  try {
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatRecTime(s) {
  const m = Math.floor(s / 60).toString().padStart(2, "0");
  const ss = (s % 60).toString().padStart(2, "0");
  return `${m}:${ss}`;
}

function mimeTypeForRecordingUri(uri) {
  const ext = (uri.split(".").pop() || "").split("?")[0].toLowerCase();
  const map = {
    m4a: "audio/mp4",
    mp4: "audio/mp4",
    caf: "audio/x-caf",
    aac: "audio/aac",
    "3gp": "audio/3gpp",
    wav: "audio/wav",
    mpeg: "audio/mpeg",
    mp3: "audio/mpeg",
  };
  return map[ext] || "audio/mp4";
}

function extensionForMime(mimeType) {
  if (mimeType.includes("3gpp")) return "3gp";
  if (mimeType.includes("caf")) return "caf";
  if (mimeType.includes("wav")) return "wav";
  if (mimeType.includes("gif")) return "gif";
  if (mimeType.startsWith("video/")) return "mp4";
  if (mimeType.startsWith("image/")) return "jpg";
  return "m4a";
}

function attachmentKind(att) {
  const mime = att?.type || "";
  const ft = att?.fileType || "";
  if (mime.startsWith("audio/") || ft === "audio" || ft === "voice") return "audio";
  if (mime.startsWith("image/") || ft === "image" || ft === "gif") return "image";
  if (mime.startsWith("video/") || ft === "video") return "video";
  return "file";
}

export default function CourtBookingChatScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const { backendUser } = useBackendAuth();

  const bookingId = String(params.bookingId || "");
  const sportTitle = String(params.sport || "Court Game");
  const venueName = String(params.venueName || "Venue");
  const timeRange = String(params.timeRange || "");
  const dateDisplay = String(params.dateDisplay || "");
  const courtName = String(params.courtName || "");

  const chatId = courtChatIdFor(bookingId);

  const selfId = String(backendUser?.id || backendUser?._id || backendUser?.userId || "");
  const selfName =
    backendUser?.name ||
    backendUser?.username ||
    backendUser?.email?.split("@")[0] ||
    "You";
  const selfAvatar =
    backendUser?.profileImage ||
    backendUser?.profilePicture ||
    backendUser?.avatar ||
    backendUser?.imageUrl ||
    "";

  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [replyingTo, setReplyingTo] = useState(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);

  const [showGifPicker, setShowGifPicker] = useState(false);
  const [gifSearchQuery, setGifSearchQuery] = useState("");
  const [gifResults, setGifResults] = useState([]);
  const [isLoadingGifs, setIsLoadingGifs] = useState(false);

  const [selectedMsg, setSelectedMsg] = useState(null);
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [reactionPickerMsg, setReactionPickerMsg] = useState(null);
  const [burstMsgId, setBurstMsgId] = useState(null);
  const [burstReactionKey, setBurstReactionKey] = useState(null);

  const [editingMsg, setEditingMsg] = useState(null);
  const [editText, setEditText] = useState("");

  const [imageModalUri, setImageModalUri] = useState(null);
  const [videoModalUri, setVideoModalUri] = useState(null);

  const listRef = useRef(null);
  const socketRef = useRef(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const audioPreparedRef = useRef(false);
  const recordingIntervalRef = useRef(null);
  const gifSearchTimeoutRef = useRef(null);
  const lastTapRef = useRef({ id: null, time: 0 });

  const scrollToBottom = useCallback(() => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  // ── Load from server ───────────────────────────────────────────────────
  const loadMessages = useCallback(async () => {
    if (!chatId) {
      setLoadingMessages(false);
      return;
    }
    try {
      const res = await getTeamMessagesAPI(chatId);
      const list = extractMessageList(res).sort(
        (a, b) => (Date.parse(a?.createdAt || "") || 0) - (Date.parse(b?.createdAt || "") || 0),
      );
      setMessages((prev) => {
        const pending = prev.filter((m) => m?._isOptimistic);
        return pending.reduce(mergeIncomingMessage, list);
      });
    } catch {
      /* keep what is on screen; socket and next foreground retry */
    } finally {
      setLoadingMessages(false);
    }
  }, [chatId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") loadMessages();
    });
    return () => sub.remove();
  }, [loadMessages]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === "active" && !socketRef.current?.connected) loadMessages();
    }, 4000);
    return () => clearInterval(timer);
  }, [loadMessages]);

  // ── Live updates (same socket server and events as team chat) ──────────
  useEffect(() => {
    if (!chatId) return undefined;
    let alive = true;

    (async () => {
      const token = await getAccessToken().catch(() => null);
      if (!alive || !token) return;
      const socket = io(MESSAGE_API_URL.replace(/\/api\/v1\/messages\/?$/, ""), {
        path: "/player-io",
        transports: ["websocket", "polling"],
        auth: { token },
        reconnection: true,
        reconnectionAttempts: 20,
        reconnectionDelay: 1000,
        forceNew: true,
      });
      socketRef.current = socket;

      const joinRoom = () => {
        socket.emit("authenticate", { name: selfName, username: backendUser?.username });
        socket.emit("join-court-chat", chatId);
      };
      socket.on("connect", () => {
        joinRoom();
        loadMessages();
      });
      socket.on("reconnect", joinRoom);

      socket.on("new-message", (payload) => {
        if (!payload || (payload.teamId && String(payload.teamId) !== chatId)) return;
        setMessages((prev) => mergeIncomingMessage(prev, payload));
        scrollToBottom();
      });
      socket.on("message-reaction", (payload) => {
        const id = String(payload?.messageId || "");
        if (!id) return;
        setMessages((prev) =>
          prev.map((m) => (messageIdOf(m) === id ? { ...m, reactions: payload.reactions || [] } : m)),
        );
      });
      socket.on("message-deleted", (payload) => {
        const id = String(payload?.messageId || "");
        if (!id) return;
        setMessages((prev) => prev.filter((m) => messageIdOf(m) !== id));
      });
      socket.on("message-updated", (payload) => {
        const id = String(payload?.messageId || "");
        if (!id) return;
        setMessages((prev) =>
          prev.map((m) =>
            messageIdOf(m) === id
              ? { ...m, message: payload.message ?? m.message, isEdited: payload.isEdited ?? true }
              : m,
          ),
        );
      });
    })();

    return () => {
      alive = false;
      const socket = socketRef.current;
      if (socket) {
        socket.emit("leave-court-chat", chatId);
        socket.removeAllListeners();
        socket.disconnect();
        socketRef.current = null;
      }
    };
  }, [chatId, selfName, backendUser?.username, loadMessages, scrollToBottom]);

  const welcomeMessage = useMemo(
    () => ({
      _id: WELCOME_ID,
      system: true,
      message: `${sportTitle} group chat created for ${venueName}${courtName ? ` • ${courtName}` : ""}`,
    }),
    [sportTitle, venueName, courtName],
  );
  const listData = useMemo(() => [welcomeMessage, ...messages], [welcomeMessage, messages]);
  const memberCount = useMemo(() => {
    const ids = new Set(messages.map(senderIdOf).filter(Boolean));
    if (selfId) ids.add(selfId);
    return Math.max(ids.size, 1);
  }, [messages, selfId]);

  useEffect(() => {
    return () => {
      clearInterval(recordingIntervalRef.current);
      if (gifSearchTimeoutRef.current) clearTimeout(gifSearchTimeoutRef.current);
    };
  }, []);

  const isOwnMessage = useCallback(
    (msg) => !!selfId && senderIdOf(msg) === selfId,
    [selfId],
  );

  // ── Media picker ────────────────────────────────────────────────────────
  const pickMedia = async () => {
    const allowed = await ensurePhotoLibraryAccess();
    if (!allowed) {
      Alert.alert("Permission needed", "Please allow access to your media library.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      quality: 1,
      allowsMultipleSelection: false,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    const lowerName = (asset.fileName || "").toLowerCase();
    const lowerUri = (asset.uri || "").toLowerCase();
    const lowerMime = (asset.mimeType || "").toLowerCase();
    const isGif =
      lowerMime === "image/gif" || lowerName.endsWith(".gif") || /\.gif(\?|$)/.test(lowerUri);
    const isVideo =
      !isGif && (asset.type === "video" || /\.(mp4|mov|avi|mkv)$/i.test(asset.uri || ""));
    setAttachments((prev) => [
      ...prev,
      {
        uri: asset.uri,
        type: isGif ? "gif" : isVideo ? "video" : "image",
        name: asset.fileName || `media_${Date.now()}.${isGif ? "gif" : isVideo ? "mp4" : "jpg"}`,
        mimeType:
          asset.mimeType || (isGif ? "image/gif" : isVideo ? "video/mp4" : "image/jpeg"),
      },
    ]);
  };

  // ── Voice recording ─────────────────────────────────────────────────────
  const ensureRecordingAudioMode = async () => {
    await AudioModule.setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
  };

  const resetRecordingUi = () => {
    setIsRecording(false);
    setIsPaused(false);
    setRecordingDuration(0);
    audioPreparedRef.current = false;
  };

  const startTimer = () => {
    recordingIntervalRef.current = setInterval(() => {
      setRecordingDuration((d) => d + 1);
    }, 1000);
  };

  const startRecording = async () => {
    try {
      const { granted } = await AudioModule.requestRecordingPermissionsAsync();
      if (!granted) {
        Alert.alert("Permission needed", "Please allow microphone access.");
        return;
      }
      await ensureRecordingAudioMode();
      await audioRecorder.prepareToRecordAsync();
      audioPreparedRef.current = true;
      audioRecorder.record();
      setIsRecording(true);
      setIsPaused(false);
      setRecordingDuration(0);
      startTimer();
    } catch {
      audioPreparedRef.current = false;
      Alert.alert("Error", "Could not start recording.");
    }
  };

  const pauseRecording = async () => {
    if (!isRecording || isPaused) return;
    clearInterval(recordingIntervalRef.current);
    try {
      await audioRecorder.pause();
      setIsPaused(true);
    } catch {
      /* recording continues; only the timer stopped */
    }
  };

  const resumeRecording = async () => {
    if (!isRecording || !isPaused) return;
    try {
      if (!audioPreparedRef.current) {
        await ensureRecordingAudioMode();
        await audioRecorder.prepareToRecordAsync();
        audioPreparedRef.current = true;
      }
      audioRecorder.record();
      setIsPaused(false);
      startTimer();
    } catch {
      /* keep paused state */
    }
  };

  const stopRecording = async () => {
    if (!isRecording && !isPaused) return;
    clearInterval(recordingIntervalRef.current);

    if (recordingDuration < 1) {
      try {
        if (audioPreparedRef.current) await audioRecorder.stop();
      } catch {}
      resetRecordingUi();
      Alert.alert("Too short", "Record for at least 1 second.");
      return;
    }

    try {
      if (audioPreparedRef.current) await audioRecorder.stop();
      let uri = audioRecorder.uri;
      if (!uri) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        uri = audioRecorder.uri;
      }
      if (!uri) {
        Alert.alert("Recording error", "Could not save the recording. Please try again.");
        return;
      }
      const mimeType = mimeTypeForRecordingUri(uri);
      setAttachments((prev) => [
        ...prev,
        {
          uri,
          type: "audio",
          name: `voice_${Date.now()}.${extensionForMime(mimeType)}`,
          mimeType,
        },
      ]);
    } catch {
      Alert.alert("Recording error", "Could not stop recording.");
    } finally {
      resetRecordingUi();
    }
  };

  const cancelRecording = async () => {
    if (!isRecording && !isPaused) return;
    clearInterval(recordingIntervalRef.current);
    try {
      if (audioPreparedRef.current) await audioRecorder.stop();
    } catch {}
    resetRecordingUi();
  };

  const removeAttachment = (index) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  // ── GIFs ────────────────────────────────────────────────────────────────
  const fetchTrendingGifs = useCallback(async () => {
    if (!GIPHY_API_KEY) return;
    setIsLoadingGifs(true);
    try {
      const res = await fetch(
        `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_API_KEY}&limit=30&rating=g`,
      );
      const data = await res.json();
      setGifResults(data?.data || []);
    } catch {
      setGifResults([]);
    } finally {
      setIsLoadingGifs(false);
    }
  }, []);

  const searchGifs = useCallback(
    async (query) => {
      if (!GIPHY_API_KEY) return;
      if (!query.trim()) {
        fetchTrendingGifs();
        return;
      }
      setIsLoadingGifs(true);
      try {
        const res = await fetch(
          `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(query)}&limit=30&rating=g`,
        );
        const data = await res.json();
        setGifResults(data?.data || []);
      } catch {
        setGifResults([]);
      } finally {
        setIsLoadingGifs(false);
      }
    },
    [fetchTrendingGifs],
  );

  useEffect(() => {
    if (showGifPicker && gifResults.length === 0 && GIPHY_API_KEY) fetchTrendingGifs();
  }, [showGifPicker, gifResults.length, fetchTrendingGifs]);

  const closeGifPicker = () => {
    setShowGifPicker(false);
    setGifSearchQuery("");
  };

  const handleGifSelect = (gif) => {
    const gifUrl = gif?.images?.original?.url;
    if (!gifUrl) return;
    setAttachments((prev) => [
      ...prev,
      {
        uri: gifUrl,
        type: "gif",
        name: gif?.title || `gif_${Date.now()}.gif`,
        mimeType: "image/gif",
        isRemote: true,
      },
    ]);
    closeGifPicker();
  };

  // ── Send ────────────────────────────────────────────────────────────────
  const sendMessage = async (overrideText) => {
    const msgText = String(overrideText ?? text).trim();
    const pending = overrideText != null ? [] : [...attachments];
    if ((!msgText && pending.length === 0) || !chatId) return;

    const msgReplyingTo = replyingTo;
    const tempId = `temp_${Date.now()}`;
    if (pending.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          _id: tempId,
          _isOptimistic: true,
          teamId: chatId,
          senderId: selfId,
          senderName: selfName,
          senderProfileImage: selfAvatar,
          message: msgText,
          attachments: [],
          replyTo: msgReplyingTo || undefined,
          reactions: [],
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    if (overrideText == null) {
      setText("");
      setAttachments([]);
    }
    setReplyingTo(null);
    scrollToBottom();

    setSending(true);
    try {
      const remoteGifs = pending
        .filter((att) => att.type === "gif" && att.isRemote)
        .map((att) => ({
          url: att.uri,
          type: "image/gif",
          name: att.name || "GIF",
          size: 0,
          fileType: "gif",
        }));
      const uploadable = pending.filter((att) => !(att.type === "gif" && att.isRemote));
      let uploaded = [];
      if (uploadable.length) {
        const uploadRes = await uploadMediaAPI(await buildMessageUploadFormData(uploadable));
        if (!uploadRes?.success || !Array.isArray(uploadRes.data) || !uploadRes.data.length) {
          throw new Error(uploadRes?.message || "Failed to upload attachment");
        }
        uploaded = uploadRes.data;
      }
      const allAttachments = [...uploaded, ...remoteGifs].map((a) => ({
        url: a.url,
        type: a.type,
        name: a.name,
        size: a.size,
        fileType: a.fileType,
      }));

      let messageType = "text";
      if (allAttachments.length) {
        const types = allAttachments.map((a) => String(a.fileType || a.type || ""));
        if (types.some((t) => t === "gif" || t.startsWith("image/gif"))) messageType = "gif";
        else if (types.some((t) => t.startsWith("audio") || t === "voice")) messageType = "audio";
        else if (types.some((t) => t.startsWith("video"))) messageType = "video";
        else if (types.some((t) => t.startsWith("image"))) messageType = "image";
        else messageType = "media";
      }

      const res = await createMessageAPI({
        teamId: chatId,
        message: msgText,
        messageType,
        senderName: selfName,
        senderProfileImage: selfAvatar || null,
        ...(msgReplyingTo?.messageId ? { replyTo: msgReplyingTo } : {}),
        attachments: allAttachments,
      });
      const saved = res?.data || res;
      const realId = messageIdOf(saved);
      setMessages((prev) => {
        const without = prev.filter((m) => {
          const id = messageIdOf(m);
          return id !== tempId && id !== realId;
        });
        return realId ? [...without, saved] : without;
      });
      if (!realId) loadMessages();

      if (realId && socketRef.current?.connected) {
        socketRef.current.emit("send-message", {
          teamId: chatId,
          _id: realId,
          message: msgText,
          messageType,
          senderName: selfName,
          senderProfileImage: selfAvatar || null,
          createdAt: saved?.createdAt || new Date().toISOString(),
          attachments: allAttachments,
          ...(saved?.replyTo ? { replyTo: saved.replyTo } : {}),
        });
      }
      scrollToBottom();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => messageIdOf(m) !== tempId));
      if (overrideText == null) {
        setText((cur) => cur || msgText);
        setAttachments(pending);
      }
      if (msgReplyingTo) setReplyingTo(msgReplyingTo);
      Alert.alert(
        "Message not sent",
        err?.response?.data?.message || err?.message || "Please check your connection and try again.",
      );
    } finally {
      setSending(false);
    }
  };

  // ── Reactions / actions ─────────────────────────────────────────────────
  const toggleReaction = useCallback(
    async (msg, reactionKey, showBurst = false) => {
      const id = messageIdOf(msg);
      if (!id || id.startsWith("temp_") || id === WELCOME_ID) return;
      try {
        const res = await toggleMessageReactionAPI(id, reactionKey);
        const payload = res?.data || res;
        setMessages((prev) =>
          prev.map((m) => (messageIdOf(m) === id ? { ...m, reactions: payload?.reactions || [] } : m)),
        );
        if (showBurst && payload?.active !== false) {
          setBurstMsgId(id);
          setBurstReactionKey(reactionKey);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        } else {
          Haptics.selectionAsync().catch(() => {});
        }
      } catch {
        Alert.alert("Reaction failed", "Could not update the reaction. Please try again.");
      }
    },
    [],
  );

  const handleMessagePress = (msg) => {
    const id = messageIdOf(msg);
    const now = Date.now();
    if (lastTapRef.current.id === id && now - lastTapRef.current.time < 320) {
      toggleReaction(msg, DEFAULT_QUICK_REACTION_KEY, true);
      lastTapRef.current = { id: null, time: 0 };
      return;
    }
    lastTapRef.current = { id, time: now };
  };

  const handleLongPress = (msg) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setSelectedMsg(msg);
    setReactionPickerMsg(msg);
    if (isOwnMessage(msg)) setActionSheetOpen(true);
    else setShowReactionPicker(true);
  };

  const startReplyToMessage = useCallback((msg) => {
    const preview = buildReplyPreviewFromMessage(msg);
    if (preview) setReplyingTo(preview);
  }, []);

  const closeActionSheet = () => setActionSheetOpen(false);

  const handleReply = () => {
    if (!selectedMsg) return;
    closeActionSheet();
    startReplyToMessage(selectedMsg);
  };

  const handleOpenReact = () => {
    closeActionSheet();
    setReactionPickerMsg(selectedMsg);
    setShowReactionPicker(true);
  };

  const handleOpenEdit = () => {
    if (!selectedMsg?.message?.trim()) {
      Alert.alert("Edit Message", "Only text messages can be edited.");
      return;
    }
    if (messageIdOf(selectedMsg).startsWith("temp_")) {
      Alert.alert("Edit Message", "This message is still sending. Try again in a moment.");
      return;
    }
    closeActionSheet();
    setEditText(selectedMsg.message);
    setEditingMsg(selectedMsg);
  };

  const handleSaveEdit = async () => {
    const trimmed = editText.trim();
    if (!editingMsg || !trimmed) return;
    const id = messageIdOf(editingMsg);
    const before = editingMsg.message;
    setMessages((prev) =>
      prev.map((m) => (messageIdOf(m) === id ? { ...m, message: trimmed, isEdited: true } : m)),
    );
    setEditingMsg(null);
    setEditText("");
    setSelectedMsg(null);
    try {
      await updateMessageAPI(id, { message: trimmed });
    } catch {
      setMessages((prev) =>
        prev.map((m) => (messageIdOf(m) === id ? { ...m, message: before } : m)),
      );
      Alert.alert("Edit failed", "Could not save your edit. Please try again.");
    }
  };

  const handleDeleteMsg = () => {
    if (!selectedMsg) return;
    const id = messageIdOf(selectedMsg);
    closeActionSheet();
    if (id.startsWith("temp_")) {
      Alert.alert("Delete Message", "This message is still sending. Try again in a moment.");
      return;
    }
    Alert.alert("Delete Message", "Are you sure you want to delete this message?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setMessages((prev) => prev.filter((m) => messageIdOf(m) !== id));
          setSelectedMsg(null);
          try {
            await deleteMessageAPI(id);
          } catch {
            loadMessages();
            Alert.alert("Delete failed", "Could not delete this message.");
          }
        },
      },
    ]);
  };

  // ── Rendering ───────────────────────────────────────────────────────────
  const pageBg = isDark ? T.bg : "#F3F4F6";
  const surfaceBg = isDark ? "#1C1C1E" : "#FFFFFF";
  const borderCol = isDark ? "#2C2C2E" : "#E5E7EB";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";
  const iconMuted = isDark ? "#A1A1AA" : "#6B7280";

  const clearBurst = () => {
    setBurstMsgId(null);
    setBurstReactionKey(null);
  };

  const renderAttachments = (atts, variant, burstKey) => {
    if (!atts?.length) return null;
    return atts.map((att, i) => {
      const url = att.url || att.uri || "";
      const kind = attachmentKind(att);
      if (kind === "image") {
        return (
          <View key={`${url}-${i}`} style={{ position: "relative", alignSelf: "flex-start" }}>
            <ChatImageAttachment
              uri={url}
              variant={variant}
              isDark={isDark}
              onPress={() => setImageModalUri(url)}
            />
            {burstKey ? (
              <ReactionBurstOverlay reactionKey={burstKey} centered size={76} onDone={clearBurst} />
            ) : null}
          </View>
        );
      }
      if (kind === "video") {
        return (
          <TouchableOpacity
            key={`${url}-${i}`}
            activeOpacity={0.9}
            onPress={() => setVideoModalUri(url)}
            style={S.videoThumb}
          >
            <ExpoImage source={{ uri: url }} style={S.videoThumbImg} contentFit="cover" />
            <View style={S.videoPlayOverlay}>
              <Ionicons name="play-circle" size={48} color="rgba(255,255,255,0.9)" />
            </View>
          </TouchableOpacity>
        );
      }
      if (kind === "audio") {
        return <VoiceMessagePlayer key={`${url}-${i}`} uri={url} variant={variant} isDark={isDark} />;
      }
      return (
        <View key={`${url}-${i}`} style={S.fileChip}>
          <Ionicons name="document" size={18} color={iconMuted} />
          <Text style={[S.fileChipText, { color: iconMuted }]} numberOfLines={1}>
            {att.name || "File"}
          </Text>
        </View>
      );
    });
  };

  const renderItem = ({ item: msg }) => {
    if (msg.system) {
      return (
        <View style={S.systemWrap}>
          <View style={[S.systemPill, { backgroundColor: isDark ? "#232326" : "#E5E7EB" }]}>
            <Text style={[S.systemText, { color: textMuted }]}>{msg.message}</Text>
          </View>
        </View>
      );
    }

    const isMe = isOwnMessage(msg);
    const id = messageIdOf(msg);
    const showBurst = burstMsgId === id && burstReactionKey;
    const atts = msg.attachments || [];
    const hasImage = atts.some((a) => attachmentKind(a) === "image");
    const mediaOnly =
      atts.length > 0 &&
      !msg.message &&
      !msg.replyTo &&
      atts.every((a) => ["image", "video"].includes(attachmentKind(a)));
    const variant = isMe ? "outgoing" : "incoming";
    const timeLabel = `${formatClock(msg.createdAt)}${msg.isEdited ? " · edited" : ""}`;

    const bubble = (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => handleMessagePress(msg)}
        onLongPress={() => handleLongPress(msg)}
        delayLongPress={350}
      >
        <View
          style={[
            S.bubble,
            isMe
              ? S.bubbleMine
              : [S.bubbleOther, { backgroundColor: surfaceBg, borderColor: borderCol }],
            mediaOnly && S.bubbleMedia,
          ]}
        >
          {showBurst && !hasImage ? (
            <ReactionBurstOverlay reactionKey={burstReactionKey} centered onDone={clearBurst} />
          ) : null}
          {msg.replyTo ? <ReplyQuote reply={msg.replyTo} variant={variant} isDark={isDark} /> : null}
          {msg.message ? (
            <Text style={[S.msgText, { color: isMe ? "#FFFFFF" : textPrimary }]}>{msg.message}</Text>
          ) : null}
          {renderAttachments(msg.attachments, variant, showBurst && hasImage ? burstReactionKey : null)}
        </View>
      </TouchableOpacity>
    );

    if (isMe) {
      return (
        <View style={S.rowMine}>
          <SwipeToReply isMe onReply={() => startReplyToMessage(msg)}>
            {bubble}
            <MessageReactionsRow
              reactions={msg.reactions}
              currentUserId={selfId}
              align="right"
              isDark={isDark}
              onToggle={(key) => toggleReaction(msg, key, true)}
            />
          </SwipeToReply>
          <Text style={[S.msgTime, { color: textMuted, textAlign: "right" }]}>{timeLabel}</Text>
        </View>
      );
    }

    return (
      <View style={S.rowOther}>
        <ExpoImage
          source={msg.senderProfileImage ? { uri: msg.senderProfileImage } : DEFAULT_PROFILE_IMAGE}
          style={S.msgAvatar}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
        <View style={{ flexShrink: 1 }}>
          <Text style={[S.senderName, { color: ACCENT_GREEN }]}>{msg.senderName || "Player"}</Text>
          <SwipeToReply onReply={() => startReplyToMessage(msg)}>
            {bubble}
            <MessageReactionsRow
              reactions={msg.reactions}
              currentUserId={selfId}
              align="left"
              isDark={isDark}
              onToggle={(key) => toggleReaction(msg, key, true)}
            />
          </SwipeToReply>
          <Text style={[S.msgTime, { color: textMuted }]}>{timeLabel}</Text>
        </View>
      </View>
    );
  };

  const recordingActive = isRecording || isPaused;
  const canSend = !sending && (text.trim().length > 0 || attachments.length > 0);
  const composerPad = keyboardInset > 0 ? 8 : Math.max(insets.bottom, 10);

  return (
    <View style={[S.root, { backgroundColor: pageBg, paddingBottom: keyboardInset }]}>
      <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

      {/* Header */}
      <View style={[S.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={S.backBtn} activeOpacity={0.75}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={S.headerCenter}>
          <Text style={S.headerTitle} numberOfLines={1}>
            {sportTitle} Group Chat
          </Text>
          <Text style={S.headerSub} numberOfLines={1}>
            {[venueName, timeRange || dateDisplay].filter(Boolean).join(" • ")}
          </Text>
        </View>
        <View style={S.memberPill}>
          <Ionicons name="people" size={13} color="#111827" />
          <Text style={S.memberPillText}>{memberCount}</Text>
        </View>
      </View>

      {/* Messages */}
      <FlatList
        ref={listRef}
        style={S.list}
        data={listData}
        keyExtractor={(item) => messageIdOf(item)}
        renderItem={renderItem}
        contentContainerStyle={S.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListFooterComponent={
          loadingMessages && messages.length === 0 ? (
            <ActivityIndicator color={ACCENT_GREEN} style={{ marginTop: 18 }} />
          ) : null
        }
      />

      {/* Quick replies */}
      {!recordingActive && attachments.length === 0 && !replyingTo ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={S.quickContent}
          style={S.quickRow}
          keyboardShouldPersistTaps="handled"
        >
          {QUICK_REPLIES.map((reply) => (
            <TouchableOpacity
              key={reply}
              onPress={() => sendMessage(reply)}
              activeOpacity={0.8}
              style={[S.quickChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}
            >
              <Text style={[S.quickChipText, { color: textPrimary }]}>{reply}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}

      {/* Composer */}
      <View style={[S.composer, { backgroundColor: surfaceBg, borderTopColor: borderCol }]}>
        {attachments.length > 0 ? (
          <View style={S.attachStrip}>
            {attachments.map((att, i) => (
              <AttachmentPreviewThumb
                key={`${att.uri || att.name}-${i}`}
                attachment={att}
                isDark={isDark}
                onRemove={() => removeAttachment(i)}
              />
            ))}
          </View>
        ) : null}

        {recordingActive ? (
          <View
            style={[
              S.recordBar,
              {
                backgroundColor: isPaused
                  ? isDark ? "rgba(245,158,11,0.18)" : "#FEF3C7"
                  : isDark ? "rgba(239,68,68,0.18)" : "#FEE2E2",
              },
            ]}
          >
            <View style={[S.recordDot, { backgroundColor: isPaused ? "#F59E0B" : "#EF4444" }]} />
            <Text style={[S.recordText, { color: isPaused ? "#B45309" : "#EF4444" }]}>
              {isPaused ? "Paused" : "Recording"} {formatRecTime(recordingDuration)}
            </Text>
            <TouchableOpacity onPress={cancelRecording}>
              <Ionicons name="close-circle" size={24} color="#EF4444" />
            </TouchableOpacity>
            <TouchableOpacity onPress={isPaused ? resumeRecording : pauseRecording}>
              <Ionicons
                name={isPaused ? "play-circle" : "pause-circle"}
                size={28}
                color={isPaused ? "#F59E0B" : "#EF4444"}
              />
            </TouchableOpacity>
            <TouchableOpacity onPress={stopRecording}>
              <Ionicons name="stop-circle" size={28} color="#EF4444" />
            </TouchableOpacity>
          </View>
        ) : null}

        {replyingTo ? (
          <View style={[S.replyBar, { backgroundColor: isDark ? "#232326" : "#F0FDF4", borderTopColor: borderCol }]}>
            <View style={S.replyAccent} />
            <View style={{ flex: 1 }}>
              <Text style={[S.replyLabel, { color: textPrimary }]}>Replying to {replyingTo.senderName}</Text>
              <ReplyQuote reply={replyingTo} variant="composer" compact isDark={isDark} />
            </View>
            <TouchableOpacity onPress={() => setReplyingTo(null)} style={{ padding: 4 }}>
              <Ionicons name="close" size={18} color={iconMuted} />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={[S.inputRow, { paddingBottom: composerPad }]}>
          <TouchableOpacity onPress={pickMedia} style={S.toolBtn}>
            <Ionicons name="image-outline" size={22} color={iconMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowGifPicker(true)} style={[S.toolBtn, S.gifBtn]}>
            <Text style={[S.gifText, { color: iconMuted }]}>GIF</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={recordingActive ? stopRecording : startRecording} style={S.toolBtn}>
            <Ionicons
              name={recordingActive ? "stop-circle" : "mic-outline"}
              size={22}
              color={recordingActive ? "#EF4444" : iconMuted}
            />
          </TouchableOpacity>

          <TextInput
            value={text}
            onChangeText={setText}
            onFocus={scrollToBottom}
            placeholder="Message group..."
            placeholderTextColor={textMuted}
            style={[S.input, { backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6", color: textPrimary }]}
            multiline
            maxLength={2000}
          />

          <TouchableOpacity
            onPress={() => sendMessage()}
            disabled={!canSend}
            activeOpacity={0.85}
            style={[S.sendBtn, { backgroundColor: canSend ? ACCENT_GREEN : borderCol }]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={17} color={canSend ? "#FFFFFF" : textMuted} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* GIF picker */}
      <Modal visible={showGifPicker} animationType="slide" transparent onRequestClose={closeGifPicker}>
        <View style={[S.sheetBackdrop, { paddingBottom: keyboardInset }]}>
          <Pressable style={{ flex: 1 }} onPress={closeGifPicker} />
          <View style={[S.gifSheet, { backgroundColor: surfaceBg, paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={S.gifHeader}>
              <View>
                <Text style={[S.sheetTitle, { color: textPrimary }]}>GIFs</Text>
                <Text style={[S.gifPowered, { color: textMuted }]}>Powered by GIPHY</Text>
              </View>
              <TouchableOpacity onPress={closeGifPicker}>
                <Ionicons name="close" size={22} color={iconMuted} />
              </TouchableOpacity>
            </View>
            <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
              <TextInput
                value={gifSearchQuery}
                onChangeText={(val) => {
                  setGifSearchQuery(val);
                  if (gifSearchTimeoutRef.current) clearTimeout(gifSearchTimeoutRef.current);
                  gifSearchTimeoutRef.current = setTimeout(() => searchGifs(val), 450);
                }}
                placeholder="Search GIFs..."
                placeholderTextColor={textMuted}
                style={[S.gifSearch, { backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6", color: textPrimary }]}
              />
            </View>
            {!GIPHY_API_KEY ? (
              <View style={S.gifEmpty}>
                <Text style={[S.sheetTitle, { color: textPrimary, fontSize: 14 }]}>GIPHY key missing</Text>
                <Text style={[S.gifPowered, { color: textMuted, marginTop: 6 }]}>
                  Add EXPO_PUBLIC_GIPHY_API_KEY in app .env
                </Text>
              </View>
            ) : isLoadingGifs ? (
              <View style={S.gifEmpty}>
                <ActivityIndicator size="small" color={ACCENT_GREEN} />
              </View>
            ) : gifResults.length === 0 ? (
              <View style={S.gifEmpty}>
                <Text style={{ color: textMuted, fontSize: 13 }}>
                  {gifSearchQuery ? "No GIFs found" : "Type to search for GIFs"}
                </Text>
              </View>
            ) : (
              <ScrollView contentContainerStyle={S.gifGrid}>
                {gifResults.map((gif) => (
                  <TouchableOpacity
                    key={gif.id}
                    activeOpacity={0.85}
                    onPress={() => handleGifSelect(gif)}
                    style={S.gifCell}
                  >
                    <Image
                      source={{ uri: gif?.images?.fixed_width_small?.url || gif?.images?.downsized?.url }}
                      style={S.gifImg}
                      resizeMode="cover"
                    />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Message actions */}
      <Modal visible={actionSheetOpen} animationType="slide" transparent onRequestClose={closeActionSheet}>
        <View style={S.sheetBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={closeActionSheet} />
          <View style={[S.actionSheet, { backgroundColor: surfaceBg, paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={[S.sheetHandle, { backgroundColor: borderCol }]} />
            {[
              { key: "reply", icon: "return-down-back-outline", label: "Reply", onPress: handleReply },
              { key: "react", icon: "happy-outline", label: "React", onPress: handleOpenReact },
              ...(selectedMsg?.message?.trim()
                ? [{ key: "edit", icon: "create-outline", label: "Edit Message", onPress: handleOpenEdit }]
                : []),
              { key: "delete", icon: "trash-outline", label: "Delete Message", onPress: handleDeleteMsg, danger: true },
            ].map((action, i, all) => (
              <TouchableOpacity
                key={action.key}
                onPress={action.onPress}
                style={[
                  S.actionRow,
                  i < all.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: borderCol },
                ]}
              >
                <Ionicons name={action.icon} size={22} color={action.danger ? "#EF4444" : textPrimary} />
                <Text style={[S.actionLabel, { color: action.danger ? "#EF4444" : textPrimary }]}>
                  {action.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>

      {/* Edit message */}
      <Modal
        visible={Boolean(editingMsg)}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingMsg(null)}
      >
        <View style={[S.sheetBackdrop, { paddingBottom: keyboardInset }]}>
          <Pressable style={{ flex: 1 }} onPress={() => setEditingMsg(null)} />
          <View style={[S.editSheet, { backgroundColor: surfaceBg, paddingBottom: Math.max(insets.bottom, 20) }]}>
            <Text style={[S.sheetTitle, { color: textPrimary, marginBottom: 12 }]}>Edit Message</Text>
            <TextInput
              value={editText}
              onChangeText={setEditText}
              multiline
              autoFocus
              placeholder="Edit your message..."
              placeholderTextColor={textMuted}
              style={[S.editInput, { backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6", color: textPrimary }]}
            />
            <View style={S.editActions}>
              <TouchableOpacity
                onPress={() => setEditingMsg(null)}
                style={[S.editCancel, { borderColor: borderCol }]}
              >
                <Text style={[S.editCancelText, { color: textMuted }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveEdit}
                disabled={!editText.trim()}
                style={[S.editSave, { opacity: editText.trim() ? 1 : 0.5 }]}
              >
                <Text style={S.editSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <TelegramReactionPicker
        visible={showReactionPicker}
        isDark={isDark}
        onClose={() => {
          setShowReactionPicker(false);
          setReactionPickerMsg(null);
        }}
        onMore={() => {
          if (reactionPickerMsg) setSelectedMsg(reactionPickerMsg);
          setShowReactionPicker(false);
          setActionSheetOpen(true);
        }}
        onSelect={(key) => {
          if (reactionPickerMsg) toggleReaction(reactionPickerMsg, key, true);
          setReactionPickerMsg(null);
        }}
      />

      {imageModalUri ? (
        <ImageViewerModal uri={imageModalUri} onClose={() => setImageModalUri(null)} />
      ) : null}
      {videoModalUri ? (
        <VideoPlayerModal uri={videoModalUri} onClose={() => setVideoModalUri(null)} />
      ) : null}
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1 },
  header: {
    backgroundColor: HEADER_BG,
    paddingHorizontal: 14,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, minWidth: 0 },
  headerTitle: { fontSize: 17, fontFamily: fonts.bold, color: "#FFFFFF" },
  headerSub: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: fonts.regular,
    color: "rgba(255,255,255,0.78)",
  },
  memberPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: LIME,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  memberPillText: { fontSize: 12, fontFamily: fonts.bold, color: "#111827" },
  listContent: { paddingHorizontal: 14, paddingVertical: 16, gap: 12 },
  systemWrap: { alignItems: "center", marginVertical: 4 },
  systemPill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, maxWidth: "90%" },
  systemText: { fontSize: 11, fontFamily: fonts.semiBold, textAlign: "center" },
  rowMine: { alignItems: "flex-end", paddingLeft: 48 },
  rowOther: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingRight: 48 },
  msgAvatar: { width: 30, height: 30, borderRadius: 15 },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    position: "relative",
  },
  bubbleMine: { backgroundColor: ACCENT_GREEN, borderBottomRightRadius: 4, alignSelf: "flex-end" },
  bubbleOther: { borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleMedia: {
    backgroundColor: "transparent",
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    marginTop: -8,
  },
  senderName: { fontSize: 11, fontFamily: fonts.bold, marginBottom: 3, marginLeft: 2 },
  msgText: { fontSize: 14, fontFamily: fonts.regular, lineHeight: 20 },
  msgTime: { marginTop: 3, fontSize: 10, fontFamily: fonts.regular, marginLeft: 2 },
  videoThumb: {
    marginTop: 8,
    borderRadius: 12,
    overflow: "hidden",
    width: 220,
    height: 165,
    alignItems: "center",
    justifyContent: "center",
  },
  videoThumbImg: { width: 220, height: 165 },
  videoPlayOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  fileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    backgroundColor: "rgba(0,0,0,0.05)",
    borderRadius: 12,
    padding: 10,
  },
  fileChipText: { fontSize: 13, flexShrink: 1 },
  list: { flex: 1 },
  quickRow: { flexGrow: 0, flexShrink: 0 },
  quickContent: { paddingHorizontal: 14, paddingVertical: 8, gap: 8, alignItems: "center" },
  quickChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },
  quickChipText: { fontSize: 12, fontFamily: fonts.semiBold },
  composer: { borderTopWidth: StyleSheet.hairlineWidth },
  attachStrip: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 14, paddingTop: 10 },
  recordBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingVertical: 10,
  },
  recordDot: { width: 10, height: 10, borderRadius: 5 },
  recordText: { fontSize: 15, fontFamily: fonts.semiBold },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  replyAccent: { width: 3, alignSelf: "stretch", backgroundColor: LIME, borderRadius: 2 },
  replyLabel: { fontSize: 12, fontFamily: fonts.bold, marginBottom: 4 },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  toolBtn: { width: 38, height: 40, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  gifBtn: { width: undefined, minWidth: 38, paddingHorizontal: 6 },
  gifText: { fontSize: 12, fontFamily: fonts.bold },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14,
    fontFamily: fonts.regular,
    marginHorizontal: 4,
  },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheetHandle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginBottom: 6 },
  sheetTitle: { fontSize: 16, fontFamily: fonts.bold },
  gifSheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: "78%" },
  gifHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  gifPowered: { fontSize: 11, fontFamily: fonts.regular },
  gifSearch: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: fonts.regular,
  },
  gifEmpty: { paddingVertical: 30, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  gifGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingBottom: 14 },
  gifCell: { width: "33.33%", padding: 4 },
  gifImg: { width: "100%", aspectRatio: 1, borderRadius: 10 },
  actionSheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 10 },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 24, paddingVertical: 16 },
  actionLabel: { fontSize: 16, fontFamily: fonts.semiBold },
  editSheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20 },
  editInput: {
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    fontFamily: fonts.regular,
    minHeight: 80,
    maxHeight: 160,
    marginBottom: 12,
    textAlignVertical: "top",
  },
  editActions: { flexDirection: "row", gap: 10 },
  editCancel: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  editCancelText: { fontSize: 14, fontFamily: fonts.semiBold },
  editSave: { flex: 1, backgroundColor: ACCENT_GREEN, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  editSaveText: { fontSize: 14, fontFamily: fonts.bold, color: "#FFFFFF" },
});
