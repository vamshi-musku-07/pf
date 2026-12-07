import fs from "fs";
import path from "path";

const root = path.resolve("app/events");
const indexPath = path.join(root, "index.jsx");
const src = fs.readFileSync(indexPath, "utf8");
const lines = src.split("\n");

const slice = (from, to) => lines.slice(from - 1, to).join("\n");

// Details inner JSX (was inside KeyboardBottomSheet showDetails)
let detailsJsx = slice(3204, 4048);
detailsJsx = detailsJsx
  .replace(/selectedEventHero/g, "eventHero")
  .replace(/selectedEventMapUri/g, "eventMapUri")
  .replace(/selectedEventIsPast/g, "eventIsPast")
  .replace(/selectedEventReminded/g, "eventReminded")
  .replace(/selectedEventEnded/g, "eventEnded")
  .replace(/selectedEventCancelled/g, "eventCancelled")
  .replace(/selectedEventFull/g, "eventFull")
  .replace(/selectedEvent/g, "event");
detailsJsx = detailsJsx.replace(/setShowDetails\(false\)/g, "router.back()");
detailsJsx = detailsJsx.replace(/setShowOwnerMenu\(false\); setShowDetails\(false\)/g, "setShowOwnerMenu(false); router.back()");
detailsJsx = detailsJsx.replace(/detailsScrollRef/g, "scrollRef");
// Full-screen hero (no sheet padding offsets)
detailsJsx = detailsJsx.replace(
  /marginHorizontal: -20,\s*\n\s*marginTop: -20,/,
  "marginHorizontal: 0,\n                    marginTop: 0,",
);
detailsJsx = detailsJsx.replace(
  /borderTopLeftRadius: 24,\s*\n\s*borderTopRightRadius: 24,/g,
  "borderRadius: 0,",
);
detailsJsx = detailsJsx.replace(
  /\{detailsLoading \? \([\s\S]*?\) : \(\s*<>\s*/m,
  "<>",
);
detailsJsx = detailsJsx.replace(/\s*<\/>\s*\)\s*\}\s*$/m, "\n</>");

const editSheet = slice(4194, 4601);
const shareModal = slice(4052, 4085);
const checkinModal = slice(4603, 4623);

const outPath = path.resolve("components/events/EventDetailsScreen.jsx");

const file = `import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Location from "expo-location";
import { LinearGradient } from "expo-linear-gradient";
import GooglePlacesInput from "@/components/GooglePlacesInput";
import KeyboardBottomSheet from "@/components/KeyboardBottomSheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  addEventCommentAPI,
  addPollAPI,
  addSignupSlotAPI,
  deleteEventAPI,
  deleteEventCommentAPI,
  getEventByIdAPI,
  getEventByShareIdAPI,
  joinEventAPI,
  leaveEventAPI,
  removePollAPI,
  removeSignupSlotAPI,
  signUpForSlotAPI,
  updateEventAPI,
  voteOnPollAPI,
  withdrawFromSlotAPI,
  addEventPhotoAPI,
  deleteEventPhotoAPI,
  addAnnouncementAPI,
  deleteAnnouncementAPI,
  postRecapAPI,
} from "@/services/EventApi";
import { getUsersByIdsAPI } from "@/services/AuthApi";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { createEventShareLink, shareEventInvite } from "@/lib/shareLinks";
import { clearUpcomingCache } from "@/lib/homeUpcomingCache";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import * as FileSystem from "expo-file-system/legacy";
import * as Notifications from "expo-notifications";
import { LUMA } from "@/components/events/EventsHome";
import { fonts } from "@/constants/typography";
import {
  GOOGLE_MAPS_API_KEY,
  CategoryPicker,
  formatDateTime,
  getCategoryBadge,
  getCategoryIcon,
  getCatConfig,
  getErrorMessage,
  getEventsTheme,
  isEventCancelled,
  isEventEnded,
  isEventFull,
  isEventOwner,
  isUserJoinedEvent,
  normalizeEventDateToInput,
  parseEventDateInput,
  parseJoinBlockReason,
  formatEventDateLabel,
} from "@/lib/eventPageHelpers";
import { getEventStyles } from "@/lib/eventPageStyles";

export default function EventDetailsScreen({ eventId: eventIdProp } = {}) {
  const router = useRouter();
  const params = useLocalSearchParams();
  const rawId = eventIdProp || (Array.isArray(params.id) ? params.id[0] : params.id);
  const eventId = typeof rawId === "string" ? rawId.trim() : "";
  const rawEdit = Array.isArray(params.edit) ? params.edit[0] : params.edit;
  const wantEdit = rawEdit === "1" || rawEdit === 1 || rawEdit === "true";
  const rawShareId = Array.isArray(params.shareId) ? params.shareId[0] : params.shareId;
  const shareIdParam = typeof rawShareId === "string" ? rawShareId.trim() : "";

  const insets = useSafeAreaInsets();
  const { backendUser } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = getEventsTheme(isDark);
  const styles = getEventStyles(T);

  const userId = backendUser?.userId || backendUser?.id || backendUser?._id || "";
  const userName = backendUser?.username || backendUser?.name || backendUser?.email || "User";

  const scrollRef = useRef(null);
  const editScrollRef = useRef(null);
  const handledShareRef = useRef("");

  const [loading, setLoading] = useState(true);
  const [event, setEvent] = useState(null);
  const [userProfiles, setUserProfiles] = useState({});
  const [joiningId, setJoiningId] = useState(null);
  const [leavingId, setLeavingId] = useState(null);
  const [deletingCommentId, setDeletingCommentId] = useState(null);
  const [joinBlockedReason, setJoinBlockedReason] = useState(null);
  const [showOwnerMenu, setShowOwnerMenu] = useState(false);
  const [remindedEventIds, setRemindedEventIds] = useState({});
  const [detailsTab, setDetailsTab] = useState("info");
  const [slotForm, setSlotForm] = useState({ title: "", description: "", maxSignups: "10" });
  const [pollForm, setPollForm] = useState({ question: "", optionsText: "" });
  const [commentText, setCommentText] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [announcementForm, setAnnouncementForm] = useState({ title: "", body: "", isPinned: false });
  const [showAnnouncementForm, setShowAnnouncementForm] = useState(false);
  const [recapForm, setRecapForm] = useState({ summary: "" });
  const [showRecapForm, setShowRecapForm] = useState(false);
  const [uploadingRecap, setUploadingRecap] = useState(false);
  const [cancellingEvent, setCancellingEvent] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareEventLink, setShareEventLink] = useState("");
  const [showCheckinQR, setShowCheckinQR] = useState(false);
  const [showEditEvent, setShowEditEvent] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", description: "", location: "", maxParticipants: "" });
  const [editPickerDate, setEditPickerDate] = useState(new Date());
  const [editShowDatePicker, setEditShowDatePicker] = useState(false);
  const [editShowTimePicker, setEditShowTimePicker] = useState(false);
  const [editTimeDisplay, setEditTimeDisplay] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editBannerAsset, setEditBannerAsset] = useState(null);

  const fetchUserProfiles = useCallback(async (ev) => {
    const ids = new Set();
    (ev?.participants || []).forEach((participant) => {
      if (participant.userId) ids.add(participant.userId);
    });
    (ev?.signupSlots || []).forEach((slot) => {
      (slot.signups || []).forEach((s) => s.userId && ids.add(s.userId));
      (slot.waitlist || []).forEach((s) => s.userId && ids.add(s.userId));
    });
    if (ids.size === 0) return;
    try {
      const profiles = await getUsersByIdsAPI([...ids]);
      setUserProfiles((prev) => ({ ...prev, ...profiles }));
    } catch {}
  }, []);

  const refreshEvent = useCallback(async (id) => {
    const data = await getEventByIdAPI(id);
    const next = data?.event || data;
    setEvent(next);
    fetchUserProfiles(next);
    return next;
  }, [fetchUserProfiles]);

  useEffect(() => {
    if (!eventId && !shareIdParam) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (eventId) {
          await refreshEvent(eventId);
        } else if (shareIdParam && handledShareRef.current !== shareIdParam) {
          handledShareRef.current = shareIdParam;
          const data = await getEventByShareIdAPI(shareIdParam);
          const shared = data?.event || data;
          if (!shared?._id) throw new Error("Shared event is unavailable");
          if (!cancelled) {
            setEvent(shared);
            fetchUserProfiles(shared);
          }
        }
      } catch (err) {
        Alert.alert("Error", getErrorMessage(err, "Failed to load event details"), [
          { text: "OK", onPress: () => router.back() },
        ]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId, shareIdParam, refreshEvent, fetchUserProfiles, router]);

  const openInMaps = (address) => {
    const encoded = encodeURIComponent(address);
    const url =
      Platform.OS === "ios"
        ? \`https://maps.apple.com/?q=\${encoded}\`
        : \`https://www.google.com/maps/search/?api=1&query=\${encoded}\`;
    Linking.openURL(url).catch(() => Alert.alert("Error", "Could not open maps"));
  };

  const openEditEvent = useCallback((target) => {
    const ev = target || event;
    if (!ev) return;
    const dateVal = normalizeEventDateToInput(ev.date);
    const parsedDate = parseEventDateInput(dateVal) || new Date();
    setEditPickerDate(parsedDate);
    const timeStr = ev.time || "";
    if (timeStr) {
      const [hh, mm] = timeStr.split(":").map(Number);
      const d = new Date();
      d.setHours(hh, mm);
      const hours12 = hh % 12 || 12;
      const ampm = hh < 12 ? "AM" : "PM";
      setEditTimeDisplay(\`\${String(hours12).padStart(2, "0")}:\${String(mm).padStart(2, "0")} \${ampm}\`);
      setEditPickerDate(d);
    } else {
      setEditTimeDisplay("");
    }
    setEditForm({
      title: ev.title || "",
      description: ev.description || "",
      date: dateVal,
      time: timeStr,
      location: ev.location || "",
      maxParticipants: String(ev.maxParticipants || "50"),
      category: ev.category || "social event",
      coordinates: null,
    });
    const existingBanner = ev.bannerUrl || ev.photos?.[0]?.url || ev.recap?.coverPhotoUrl || null;
    setEditBannerAsset(existingBanner ? { uri: existingBanner, existing: true } : null);
    setShowEditEvent(true);
  }, [event]);

  useEffect(() => {
    if (wantEdit && event && !loading) openEditEvent(event);
  }, [wantEdit, event, loading, openEditEvent]);

  const prepareBannerAsset = async (uri, mimeType) => {
    const manipulated = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1280 } }], {
      compress: 0.75,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    let base64 = manipulated.base64 || null;
    if (!base64 && manipulated.uri) {
      base64 = await FileSystem.readAsStringAsync(manipulated.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
    if (!base64) throw new Error("Could not encode banner image");
    return { uri: manipulated.uri || uri, mimeType: "image/jpeg", base64, existing: false };
  };

  const pickEditBanner = async () => {
    if (!(await ensurePhotoLibraryAccess())) {
      Alert.alert("Permission needed", "Please allow photo access to add a banner.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.length) return;
    try {
      setEditBannerAsset(await prepareBannerAsset(result.assets[0].uri, result.assets[0].mimeType));
    } catch {
      Alert.alert("Banner", "Could not process that image.");
    }
  };

  const handleEditEvent = async () => {
    if (!event?._id) return;
    if (!editForm.title.trim()) return Alert.alert("Error", "Title is required");
    if (!editForm.date.trim()) return Alert.alert("Error", "Date is required");
    setSavingEdit(true);
    try {
      const payload = {
        title: editForm.title.trim(),
        description: editForm.description.trim() || undefined,
        date: editForm.date,
        time: editForm.time || undefined,
        location: editForm.location.trim() || undefined,
        maxParticipants: editForm.maxParticipants ? parseInt(editForm.maxParticipants, 10) : undefined,
        category: editForm.category,
        ...(editForm.coordinates ? { coordinates: editForm.coordinates } : {}),
      };
      if ((editBannerAsset?.base64 || editBannerAsset?.uri) && !editBannerAsset.existing) {
        try {
          payload.banner =
            editBannerAsset.base64 ||
            (await FileSystem.readAsStringAsync(editBannerAsset.uri, {
              encoding: FileSystem.EncodingType.Base64,
            }));
          payload.bannerMimeType = editBannerAsset.mimeType || "image/jpeg";
        } catch {
          Alert.alert("Banner", "Could not read the new banner. Saving other changes only.");
        }
      }
      const res = await updateEventAPI(event._id, payload);
      const updated = res?.event || res?.data || res;
      if (updated?._id) setEvent(updated);
      setShowEditEvent(false);
      setEditBannerAsset(null);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to update event"));
    } finally {
      setSavingEdit(false);
    }
  };

  const showJoinBlocked = (reason) => {
    setJoinBlockedReason(reason);
    const title =
      reason === "cancelled" ? "Event cancelled"
      : reason === "ended" ? "Event ended"
      : reason === "full" ? "Event full"
      : "Can't join";
    const message =
      reason === "cancelled" ? "This event has been cancelled and is no longer accepting participants."
      : reason === "ended" ? "This event has already taken place."
      : reason === "full" ? "This event has reached its participant limit."
      : "This event is no longer accepting participants.";
    Alert.alert(title, message);
  };

  const handleJoin = async () => {
    if (!event?._id || joiningId || leavingId) return;
    if (isEventCancelled(event)) return showJoinBlocked("cancelled");
    if (isEventEnded(event)) return showJoinBlocked("ended");
    if (isEventFull(event)) return showJoinBlocked("full");
    setJoinBlockedReason(null);
    setJoiningId(event._id);
    try {
      await joinEventAPI(event._id, userName);
      await clearUpcomingCache();
      await refreshEvent(event._id);
    } catch (err) {
      const blockReason = parseJoinBlockReason(err);
      if (blockReason) showJoinBlocked(blockReason);
      else Alert.alert("Couldn't join", getErrorMessage(err, "Please try again in a moment."));
    } finally {
      setJoiningId(null);
    }
  };

  const handleLeave = () => {
    if (!event?._id || leavingId || joiningId) return;
    Alert.alert("Leave Event", "Are you sure you want to leave this event?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          setLeavingId(event._id);
          try {
            await leaveEventAPI(event._id);
            await clearUpcomingCache();
            await refreshEvent(event._id);
          } catch (err) {
            Alert.alert("Error", getErrorMessage(err, "Failed to leave event"));
          } finally {
            setLeavingId(null);
          }
        },
      },
    ]);
  };

  const handleDelete = () => {
    if (!event?._id) return;
    Alert.alert("Delete Event", "Delete this event permanently?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteEventAPI(event._id);
            router.back();
          } catch (err) {
            Alert.alert("Error", getErrorMessage(err, "Failed to delete event"));
          }
        },
      },
    ]);
  };

  const handleCancelEvent = () => {
    if (!event?._id) return;
    const isCancelled = event.status === "cancelled";
    Alert.alert(
      isCancelled ? "Reopen Event" : "Cancel Event",
      isCancelled ? "Reopen this event so participants can join again?" : "Cancel this event? Participants will see it as cancelled.",
      [
        { text: "No", style: "cancel" },
        {
          text: isCancelled ? "Reopen" : "Cancel Event",
          style: isCancelled ? "default" : "destructive",
          onPress: async () => {
            setCancellingEvent(true);
            try {
              const res = await updateEventAPI(event._id, { status: isCancelled ? "active" : "cancelled" });
              const updated = res?.event || res?.data || res;
              if (updated?._id) setEvent(updated);
            } catch (err) {
              Alert.alert("Error", getErrorMessage(err, "Failed to update event"));
            } finally {
              setCancellingEvent(false);
            }
          },
        },
      ],
    );
  };

  const handleAddSlot = async () => {
    if (!event?._id || !slotForm.title.trim()) return Alert.alert("Error", "Slot title is required");
    setSubmittingAction(true);
    try {
      await addSignupSlotAPI(event._id, {
        title: slotForm.title.trim(),
        description: slotForm.description.trim(),
        maxSignups: slotForm.maxSignups ? parseInt(slotForm.maxSignups, 10) : 10,
      });
      setSlotForm({ title: "", description: "", maxSignups: "10" });
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to add slot"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRemoveSlot = async (slotId) => {
    if (!event?._id) return;
    setSubmittingAction(true);
    try {
      await removeSignupSlotAPI(event._id, slotId);
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to remove slot"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleSlotSignupToggle = async (slot) => {
    if (!event?._id) return;
    const signed = (slot?.signups || []).some((s) => s.userId === userId);
    const waitlisted = (slot?.waitlist || []).some((s) => s.userId === userId);
    const maxSignups = slot?.maxSignups || 1;
    const willBeWaitlisted = !signed && !waitlisted && (slot?.signups || []).length >= maxSignups;
    setSubmittingAction(true);
    try {
      if (signed || waitlisted) await withdrawFromSlotAPI(event._id, slot._id);
      else {
        await signUpForSlotAPI(event._id, slot._id, userName);
        if (willBeWaitlisted) {
          Notifications.scheduleNotificationAsync({
            content: {
              title: "You're on the waitlist",
              body: \`We'll notify you when a spot opens in "\${slot.title}" for \${event.title}\`,
              data: { eventId: event._id, slotId: slot._id },
            },
            trigger: null,
          }).catch(() => {});
        }
      }
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to update signup"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleAddPoll = async () => {
    if (!event?._id || !pollForm.question.trim()) return Alert.alert("Error", "Poll question is required");
    const options = pollForm.optionsText.split(",").map((o) => o.trim()).filter(Boolean).map((text) => ({ text }));
    if (options.length < 2) return Alert.alert("Error", "Enter at least 2 options separated by commas");
    setSubmittingAction(true);
    try {
      await addPollAPI(event._id, { question: pollForm.question.trim(), options });
      setPollForm({ question: "", optionsText: "" });
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to add poll"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRemovePoll = async (pollId) => {
    if (!event?._id) return;
    setSubmittingAction(true);
    try {
      await removePollAPI(event._id, pollId);
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to remove poll"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleVote = async (pollId, optionIndex) => {
    if (!event?._id) return;
    setSubmittingAction(true);
    try {
      await voteOnPollAPI(event._id, pollId, optionIndex);
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to vote"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleAddComment = async () => {
    if (!event?._id || !commentText.trim()) return;
    setSubmittingAction(true);
    try {
      await addEventCommentAPI(event._id, { text: commentText.trim(), name: userName });
      setCommentText("");
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to add comment"));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!event?._id || deletingCommentId) return;
    setDeletingCommentId(commentId);
    try {
      await deleteEventCommentAPI(event._id, commentId);
      await refreshEvent(event._id);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to delete comment"));
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleShareEvent = () => {
    if (!event?.shareId) return;
    setShareEventLink(createEventShareLink(event.shareId));
    setShowShareModal(true);
  };

  const handleNativeShare = async () => {
    try {
      await shareEventInvite({ title: event?.title, eventTitle: event?.title, shareId: event?.shareId });
    } catch {}
  };

  const scheduleReminder = async (ev) => {
    if (!ev?._id || remindedEventIds[ev._id]) return;
    const eventDate = new Date(ev.date);
    const [h, m] = (ev.time || "00:00").split(":").map(Number);
    eventDate.setHours(h, m, 0, 0);
    const now = new Date();
    if (eventDate <= now) {
      Alert.alert("Event Ended", "This event has already taken place. Reminders can only be set for upcoming events.");
      return;
    }
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      const { status: s2 } = await Notifications.requestPermissionsAsync();
      if (s2 !== "granted") return;
    }
    const oneDayBefore = new Date(eventDate.getTime() - 24 * 60 * 60 * 1000);
    const twoHoursBefore = new Date(eventDate.getTime() - 2 * 60 * 60 * 1000);
    const oneHourBefore = new Date(eventDate.getTime() - 60 * 60 * 1000);
    const scheduled = [];
    if (oneDayBefore > now) {
      await Notifications.scheduleNotificationAsync({
        content: { title: \`Tomorrow: \${ev.title}\`, body: \`\${ev.time} at \${ev.location}\`, data: { eventId: ev._id } },
        trigger: { date: oneDayBefore },
      });
      scheduled.push("1 day before");
    }
    if (twoHoursBefore > now) {
      await Notifications.scheduleNotificationAsync({
        content: { title: \`Are you ready? \${ev.title}\`, body: \`Starts in 2 hours at \${ev.location}\`, data: { eventId: ev._id } },
        trigger: { date: twoHoursBefore },
      });
      scheduled.push("2 hours before");
    }
    if (oneHourBefore > now && twoHoursBefore <= now) {
      await Notifications.scheduleNotificationAsync({
        content: { title: \`Starting soon: \${ev.title}\`, body: \`In 1 hour at \${ev.location}\`, data: { eventId: ev._id } },
        trigger: { date: oneHourBefore },
      });
      scheduled.push("1 hour before");
    }
    if (scheduled.length > 0) {
      setRemindedEventIds((prev) => ({ ...prev, [ev._id]: true }));
      Alert.alert("Reminder Set", \`You'll be notified \${scheduled.join(", ")}.\`);
    } else {
      Alert.alert("Starts Very Soon", "The event is less than 1 hour away — no reminder needed!");
    }
  };

  const handleAddPhoto = async () => {
    if (!event?._id) return;
    if (!(await ensurePhotoLibraryAccess())) return Alert.alert("Permission needed", "Please allow photo access.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", allowsEditing: true, quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    setUploadingPhoto(true);
    try {
      const asset = result.assets[0];
      const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      const res = await addEventPhotoAPI(event._id, base64, asset.mimeType || "image/jpeg", "");
      if (res.event) setEvent(res.event);
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to upload photo");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDeletePhoto = (photoId) => {
    Alert.alert("Delete Photo", "Remove this photo?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await deleteEventPhotoAPI(event._id, photoId);
            if (res.event) setEvent(res.event);
          } catch {
            Alert.alert("Error", "Failed to delete photo");
          }
        },
      },
    ]);
  };

  const handleAddAnnouncement = async () => {
    if (!announcementForm.title.trim() || !announcementForm.body.trim()) return Alert.alert("Error", "Title and message are required");
    try {
      const res = await addAnnouncementAPI(event._id, announcementForm);
      if (res.event) setEvent(res.event);
      setAnnouncementForm({ title: "", body: "", isPinned: false });
      setShowAnnouncementForm(false);
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to post announcement");
    }
  };

  const handleDeleteAnnouncement = (id) => {
    Alert.alert("Delete", "Remove this announcement?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await deleteAnnouncementAPI(event._id, id);
            if (res.event) setEvent(res.event);
          } catch {
            Alert.alert("Error", "Failed to delete");
          }
        },
      },
    ]);
  };

  const handlePostRecap = async () => {
    if (!recapForm.summary.trim()) return Alert.alert("Error", "Summary is required");
    setUploadingRecap(true);
    try {
      const payload = { summary: recapForm.summary.trim() };
      if (recapForm.file && recapForm.mimeType) {
        payload.file = recapForm.file;
        payload.mimeType = recapForm.mimeType;
      }
      const res = await postRecapAPI(event._id, payload);
      if (res.event) setEvent(res.event);
      setShowRecapForm(false);
      setRecapForm({ summary: "" });
    } catch (err) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to post recap");
    } finally {
      setUploadingRecap(false);
    }
  };

  const handlePickRecapCover = async () => {
    if (!(await ensurePhotoLibraryAccess())) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", allowsEditing: true, quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    const base64 = await FileSystem.readAsStringAsync(result.assets[0].uri, { encoding: FileSystem.EncodingType.Base64 });
    setRecapForm((p) => ({ ...p, file: base64, mimeType: result.assets[0].mimeType || "image/jpeg", coverPreview: result.assets[0].uri }));
  };

  const isOwner = event && isEventOwner(event, userId);
  const isJoinedSelected = event && isUserJoinedEvent(event, userId) && !isOwner;
  const eventEnded = event && isEventEnded(event);
  const eventCancelled = event && isEventCancelled(event);
  const eventFull = event && isEventFull(event);
  const canParticipate = isOwner || (isJoinedSelected && !eventCancelled && !eventEnded);
  const eventDateObj = event?.date
    ? (() => {
        const d = new Date(event.date);
        if (event.time) {
          const [hh, mm] = String(event.time).split(":").map(Number);
          d.setHours(hh || 0, mm || 0, 0, 0);
        } else {
          d.setHours(23, 59, 59, 0);
        }
        return d;
      })()
    : null;
  const eventIsPast = eventDateObj ? eventDateObj < new Date() : false;
  const eventReminded = !!remindedEventIds[event?._id];
  const eventHero = event?.bannerUrl || event?.photos?.[0]?.url || event?.recap?.coverPhotoUrl || null;
  const eventMapUri =
    event?.location
      ? \`https://maps.googleapis.com/maps/api/staticmap?center=\${encodeURIComponent(event.location)}&zoom=15&size=600x300&markers=color:red%7C\${encodeURIComponent(event.location)}&key=\${GOOGLE_MAPS_API_KEY}\`
      : null;

  const detailCircleBtn = {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  };

  const modalSheetBottomPad = Math.max(40, insets.bottom + 24);
  const shareModalSheet = {
    backgroundColor: T.surface,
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

  if (loading && !event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: T.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color={T.accent} />
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: T.bg, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: T.textMuted }}>Event not found</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: T.accent, fontWeight: "700" }}>Go back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: T.bg }} edges={["top", "left", "right"]}>
      <StatusBar backgroundColor={T.bg} barStyle={isDark ? "light-content" : "dark-content"} />
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
${detailsJsx
  .split("\n")
  .map((l) => "        " + l)
  .join("\n")}
      </ScrollView>

${shareModal}
${checkinModal}
${editSheet}
    </SafeAreaView>
  );
}
`;

// Fix handler calls in JSX that still use old signatures
let fixed = file
  .replace(/handleJoin\(event\._id, event\)/g, "handleJoin()")
  .replace(/handleLeave\(event\._id\)/g, "handleLeave()")
  .replace(/handleDelete\(event\._id\)/g, "handleDelete()")
  .replace(/selectedEvent/g, "event")
  .replace(/openEditEvent\(\)/g, "openEditEvent(event)")

fs.writeFileSync(outPath, fixed);
console.log("Wrote", outPath);