import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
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
  getEventsAPI,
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
  toggleEventLikeAPI,
  toggleCommentLikeAPI,
  reportEventAPI,
  reportCommentAPI,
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
  getEventCreatorId,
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
  getParticipantCount,
} from "@/lib/eventPageHelpers";
import { getEventStyles } from "@/lib/eventPageStyles";

const SCREEN_W = Dimensions.get("window").width;
const SCREEN_H = Dimensions.get("window").height;
const H_PAD = 16;
const BANNER_W = SCREEN_W - H_PAD * 2;
const BANNER_H = Math.round(BANNER_W * 0.56);
const SIMILAR_CARD_W = Math.round(SCREEN_W * 0.72);

const RELATED_TOPICS_BY_CATEGORY = {
  tech: ["Artificial Intelligence", "Machine Learning", "Natural Language Processing", "Data Science", "Open Source"],
  gaming: ["Esports", "Gaming", "Tournaments", "Community", "Streaming"],
  music: ["Live Music", "Concerts", "DJ", "Nightlife", "Festivals"],
  food: ["Food & Drink", "Restaurants", "Tasting", "Cooking", "Local"],
  fitness: ["Fitness", "Wellness", "Yoga", "Training", "Health"],
  sports: ["Sports", "Match Day", "Training", "Outdoors", "Community"],
  arts: ["Arts", "Culture", "Exhibition", "Creative", "Workshop"],
  networking: ["Networking", "Startups", "Career", "Community", "Meetup"],
  outdoor: ["Outdoor", "Adventure", "Hiking", "Nature", "Travel"],
  workshop: ["Workshop", "Learning", "Skills", "Hands-on", "Community"],
  "social event": ["Social", "Meetup", "Community", "Friends", "Local"],
  "volunteer work": ["Volunteer", "Community", "Nonprofit", "Impact", "Local"],
  fundraiser: ["Fundraiser", "Charity", "Community", "Nonprofit", "Impact"],
  other: ["Community", "Meetup", "Local", "Events", "Social"],
};

const formatDetailWeekdayDate = (dateValue) => {
  const parsed = parseEventDateInput(dateValue) || (dateValue ? new Date(dateValue) : null);
  if (!parsed || Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatDetailClock = (timeStr) => {
  if (!timeStr) return "";
  const [hhRaw, mmRaw] = String(timeStr).split(":");
  const hh = Number(hhRaw);
  const mm = Number(mmRaw);
  if (!Number.isFinite(hh)) return String(timeStr);
  const ampm = hh >= 12 ? "pm" : "am";
  const h12 = hh % 12 || 12;
  const mins = Number.isFinite(mm) ? String(mm).padStart(2, "0") : "00";
  return `${h12}:${mins} ${ampm}`;
};

const getHostDisplayName = (ev) => {
  if (ev?.creatorName) return String(ev.creatorName);
  const createdBy = ev?.createdBy;
  if (createdBy && typeof createdBy === "object") {
    return createdBy.username || createdBy.name || createdBy.email || "Host";
  }
  return "Host";
};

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
  const userName = (() => {
    const raw =
      backendUser?.username ||
      backendUser?.name ||
      backendUser?.fullname ||
      backendUser?.displayName ||
      "";
    if (raw && !String(raw).includes("@")) return String(raw).trim();
    const email = String(backendUser?.email || raw || "").trim();
    if (email.includes("@")) {
      const local = email.split("@")[0].replace(/[._+-]+/g, " ").trim();
      return local || "User";
    }
    return "User";
  })();

  const scrollRef = useRef(null);
  const editScrollRef = useRef(null);
  const handledShareRef = useRef("");
  const openedEditRef = useRef(false);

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
  const [saved, setSaved] = useState(false);
  const [likingEvent, setLikingEvent] = useState(false);
  const [likingCommentId, setLikingCommentId] = useState(null);
  const [expandedComments, setExpandedComments] = useState({});
  const [commentMenuId, setCommentMenuId] = useState(null);
  const [showCommentSheet, setShowCommentSheet] = useState(false);
  const [replyTarget, setReplyTarget] = useState(null); // { parentId, name }
  const [expandedThreads, setExpandedThreads] = useState({});
  const [similarEvents, setSimilarEvents] = useState([]);
  const [similarSaved, setSimilarSaved] = useState({});
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [photoViewerIndex, setPhotoViewerIndex] = useState(0);
  const photoViewerListRef = useRef(null);
  const commentInputRef = useRef(null);
  const commentSheetScrollRef = useRef(null);

  const fetchUserProfiles = useCallback(async (ev) => {
    const ids = new Set();
    const creatorId = getEventCreatorId(ev);
    if (creatorId) ids.add(creatorId);
    (ev?.participants || []).forEach((participant) => {
      if (participant.userId) ids.add(participant.userId);
    });
    (ev?.comments || []).forEach((c) => {
      if (c.userId) ids.add(c.userId);
    });
    (ev?.signupSlots || []).forEach((slot) => {
      (slot.signups || []).forEach((s) => s.userId && ids.add(s.userId));
      (slot.waitlist || []).forEach((s) => s.userId && ids.add(s.userId));
    });
    (ev?.photos || []).forEach((p) => {
      if (p.uploadedBy) ids.add(p.uploadedBy);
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
    setSaved(!!next?.likedByMe);
    fetchUserProfiles(next);
    return next;
  }, [fetchUserProfiles]);

  useEffect(() => {
    if (!event) return;
    setSaved(!!event.likedByMe);
  }, [event?._id, event?.likedByMe]);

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

  useEffect(() => {
    if (!event?._id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getEventsAPI({ limit: 30, category: event.category || undefined });
        const list = res?.events || res?.data || [];
        const filtered = list
          .filter(
            (ev) =>
              String(ev._id) !== String(event._id) &&
              !isEventCancelled(ev) &&
              !isEventEnded(ev)
          )
          .slice(0, 8);
        if (!cancelled) {
          setSimilarEvents(filtered);
          const likedSeed = {};
          filtered.forEach((ev) => {
            if (ev?._id && ev.likedByMe) likedSeed[ev._id] = true;
          });
          setSimilarSaved(likedSeed);
        }
        const ids = new Set();
        filtered.forEach((ev) => {
          (ev.participants || []).slice(0, 3).forEach((p) => p.userId && ids.add(p.userId));
          const cid = getEventCreatorId(ev);
          if (cid) ids.add(cid);
        });
        if (ids.size > 0) {
          try {
            const profiles = await getUsersByIdsAPI([...ids]);
            if (!cancelled) setUserProfiles((prev) => ({ ...prev, ...profiles }));
          } catch {}
        }
      } catch {
        if (!cancelled) setSimilarEvents([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [event?._id, event?.category]);

  const openInMaps = (address) => {
    const encoded = encodeURIComponent(address);
    const url =
      Platform.OS === "ios"
        ? `https://maps.apple.com/?q=${encoded}`
        : `https://www.google.com/maps/search/?api=1&query=${encoded}`;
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
      setEditTimeDisplay(`${String(hours12).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${ampm}`);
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
    if (!wantEdit || !event || loading || openedEditRef.current) return;
    openedEditRef.current = true;
    openEditEvent(event);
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
              body: `We'll notify you when a spot opens in "${slot.title}" for ${event.title}`,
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

  const openCommentSheet = useCallback((reply = null) => {
    if (reply?.parentId) {
      setReplyTarget({ parentId: reply.parentId, name: reply.name || "User" });
      setCommentText("");
    } else if (!reply) {
      setReplyTarget(null);
    }
    setShowCommentSheet(true);
    setTimeout(() => commentInputRef.current?.focus?.(), Platform.OS === "ios" ? 350 : 200);
  }, []);

  const closeCommentSheet = useCallback(() => {
    setShowCommentSheet(false);
    setCommentMenuId(null);
    setReplyTarget(null);
  }, []);

  const handleAddComment = async () => {
    if (!event?._id || !commentText.trim()) return;
    const owner = isEventOwner(event, userId);
    const joined = isUserJoinedEvent(event, userId);
    if (!owner && !joined) {
      Alert.alert("Join required", "Attend this event to leave a comment.");
      return;
    }
    setSubmittingAction(true);
    try {
      const payload = { text: commentText.trim(), name: userName };
      if (replyTarget?.parentId) {
        payload.parentId = replyTarget.parentId;
        payload.replyToName = replyTarget.name || "";
      }
      await addEventCommentAPI(event._id, payload);
      if (replyTarget?.parentId) {
        setExpandedThreads((prev) => ({ ...prev, [replyTarget.parentId]: true }));
      }
      setCommentText("");
      setReplyTarget(null);
      await refreshEvent(event._id);
      closeCommentSheet();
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

  const handleToggleEventLike = async () => {
    if (!event?._id || likingEvent) return;
    const prevEvent = event;
    const nextLiked = !saved;
    setLikingEvent(true);
    setSaved(nextLiked);
    setEvent((curr) =>
      curr
        ? {
            ...curr,
            likedByMe: nextLiked,
            likeCount: Math.max(0, (Number(curr.likeCount) || 0) + (nextLiked ? 1 : -1)),
          }
        : curr
    );
    try {
      const res = await toggleEventLikeAPI(event._id);
      if (res?.event) setEvent(res.event);
      if (typeof res?.liked === "boolean") setSaved(res.liked);
    } catch (err) {
      setEvent(prevEvent);
      setSaved(!!prevEvent?.likedByMe);
      Alert.alert("Error", getErrorMessage(err, "Failed to update like"));
    } finally {
      setLikingEvent(false);
    }
  };

  const handleToggleCommentLike = async (commentId) => {
    if (!event?._id || !commentId || likingCommentId) return;
    const prevEvent = event;
    setLikingCommentId(commentId);
    setEvent((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        comments: (curr.comments || []).map((c) => {
          if (String(c._id) !== String(commentId)) return c;
          const liked = !!c.likedByMe;
          const count = Number(c.likeCount) || (Array.isArray(c.likes) ? c.likes.length : 0);
          return {
            ...c,
            likedByMe: !liked,
            likeCount: Math.max(0, liked ? count - 1 : count + 1),
          };
        }),
      };
    });
    try {
      const res = await toggleCommentLikeAPI(event._id, commentId, userName);
      if (res?.event) setEvent(res.event);
      else if (typeof res?.liked === "boolean") {
        setEvent((curr) => {
          if (!curr) return curr;
          return {
            ...curr,
            comments: (curr.comments || []).map((c) =>
              String(c._id) === String(commentId)
                ? { ...c, likedByMe: res.liked, likeCount: res.likeCount }
                : c
            ),
          };
        });
      }
    } catch (err) {
      setEvent(prevEvent);
      Alert.alert("Error", getErrorMessage(err, "Failed to update like"));
    } finally {
      setLikingCommentId(null);
    }
  };

  const openReportSheet = (title, onPick) => {
    Alert.alert(title, "Why are you reporting this?", [
      { text: "Spam", onPress: () => onPick("spam") },
      { text: "Harassment", onPress: () => onPick("harassment") },
      { text: "Inappropriate", onPress: () => onPick("inappropriate") },
      { text: "Other", onPress: () => onPick("other") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const handleReportComment = (commentId) => {
    if (!event?._id || !commentId) return;
    openReportSheet("Report comment", async (reason) => {
      try {
        await reportCommentAPI(event._id, commentId, reason);
        Alert.alert("Reported", "Thanks — we'll review this comment.");
      } catch (err) {
        Alert.alert("Error", getErrorMessage(err, "Failed to submit report"));
      }
    });
  };

  const handleReportEvent = () => {
    if (!event?._id) return;
    openReportSheet("Report event", async (reason) => {
      try {
        await reportEventAPI(event._id, reason);
        Alert.alert("Reported", "Thanks — we'll review this event.");
      } catch (err) {
        Alert.alert("Error", getErrorMessage(err, "Failed to submit report"));
      }
    });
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

  const toGoogleCalendarStamp = (d) => {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
      `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
    );
  };

  const openInGoogleCalendar = async (ev) => {
    if (!ev?.date) {
      Alert.alert("Calendar", "This event has no date yet.");
      return;
    }
    const start = new Date(ev.date);
    if (Number.isNaN(start.getTime())) {
      Alert.alert("Calendar", "Could not read this event's date.");
      return;
    }
    if (ev.time) {
      const [h, m] = String(ev.time).split(":").map(Number);
      start.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
    } else {
      start.setHours(9, 0, 0, 0);
    }
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    const dates = `${toGoogleCalendarStamp(start)}/${toGoogleCalendarStamp(end)}`;
    // Build manually — avoid canOpenURL (often false for https on Android 11+)
    const webUrl =
      "https://www.google.com/calendar/render?action=TEMPLATE" +
      `&text=${encodeURIComponent(ev.title || "Event")}` +
      `&dates=${encodeURIComponent(dates)}` +
      `&details=${encodeURIComponent(ev.description || "")}` +
      `&location=${encodeURIComponent(ev.location || "")}`;
    try {
      await Linking.openURL(webUrl);
    } catch (err) {
      Alert.alert("Calendar", getErrorMessage(err, "Could not open Google Calendar."));
    }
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
        content: { title: `Tomorrow: ${ev.title}`, body: `${ev.time} at ${ev.location}`, data: { eventId: ev._id } },
        trigger: { date: oneDayBefore },
      });
      scheduled.push("1 day before");
    }
    if (twoHoursBefore > now) {
      await Notifications.scheduleNotificationAsync({
        content: { title: `Are you ready? ${ev.title}`, body: `Starts in 2 hours at ${ev.location}`, data: { eventId: ev._id } },
        trigger: { date: twoHoursBefore },
      });
      scheduled.push("2 hours before");
    }
    if (oneHourBefore > now && twoHoursBefore <= now) {
      await Notifications.scheduleNotificationAsync({
        content: { title: `Starting soon: ${ev.title}`, body: `In 1 hour at ${ev.location}`, data: { eventId: ev._id } },
        trigger: { date: oneHourBefore },
      });
      scheduled.push("1 hour before");
    }
    if (scheduled.length > 0) {
      setRemindedEventIds((prev) => ({ ...prev, [ev._id]: true }));
      Alert.alert("Reminder Set", `You'll be notified ${scheduled.join(", ")}.`);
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
            if (res.event) {
              setEvent(res.event);
              const remaining = res.event.photos || [];
              if (photoViewerOpen) {
                if (remaining.length === 0) {
                  setPhotoViewerOpen(false);
                  setPhotoViewerIndex(0);
                } else {
                  setPhotoViewerIndex((idx) => Math.min(idx, remaining.length - 1));
                }
              }
            }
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
      ? `https://maps.googleapis.com/maps/api/staticmap?center=${encodeURIComponent(event.location)}&zoom=15&size=600x300&markers=color:red%7C${encodeURIComponent(event.location)}&key=${GOOGLE_MAPS_API_KEY}`
      : null;

  const hostId = getEventCreatorId(event);
  const hostProfile = hostId ? userProfiles[hostId] : null;
  const hostName = hostProfile?.username || hostProfile?.name || getHostDisplayName(event);
  const hostAvatar = hostProfile?.profilePicture || null;
  const detailDateLabel = formatDetailWeekdayDate(event?.date);
  const detailTimeLabel = formatDetailClock(event?.time);
  const tzLabel = (() => {
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(new Date());
      return parts.find((p) => p.type === "timeZoneName")?.value || "";
    } catch {
      return "";
    }
  })();

  const navIconBtn = {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  };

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

  const stickyCtaLabel = isOwner
    ? "Hosting"
    : isJoinedSelected
      ? "Going"
      : eventCancelled || eventEnded || eventFull
        ? "Unavailable"
        : "Attend";
  const stickyCtaDisabled =
    isOwner || eventCancelled || eventEnded || eventFull || joiningId === event?._id || leavingId === event?._id;
  const onStickyCta = () => {
    if (isOwner || eventCancelled || eventEnded || eventFull) return;
    if (isJoinedSelected) handleLeave();
    else handleJoin();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: LUMA.bg }} edges={["left", "right"]}>
      <StatusBar backgroundColor={LUMA.bg} barStyle="light-content" />

      {/* Top nav — Luma style */}
      <View
        style={{
          paddingTop: insets.top + 4,
          paddingHorizontal: H_PAD,
          paddingBottom: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          zIndex: showOwnerMenu ? 60 : 2,
          backgroundColor: LUMA.bg,
        }}
      >
        <TouchableOpacity onPress={() => { setShowOwnerMenu(false); router.back(); }} style={navIconBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TouchableOpacity>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <TouchableOpacity onPress={handleShareEvent} style={navIconBtn} hitSlop={8}>
            <Ionicons name="share-outline" size={22} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleToggleEventLike}
            disabled={likingEvent}
            style={navIconBtn}
            hitSlop={8}
          >
            <Ionicons name={saved ? "heart" : "heart-outline"} size={22} color={saved ? LUMA.heart : "#fff"} />
          </TouchableOpacity>
          {isOwner ? (
            <TouchableOpacity onPress={() => setShowOwnerMenu((p) => !p)} style={navIconBtn} hitSlop={8}>
              <Ionicons name="ellipsis-horizontal" size={22} color="#fff" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {isOwner && showOwnerMenu ? (
        <>
          <Pressable onPress={() => setShowOwnerMenu(false)} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 }} />
          <View
            style={{
              position: "absolute",
              top: insets.top + 52,
              right: H_PAD,
              backgroundColor: LUMA.surfaceAlt,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: LUMA.border,
              overflow: "hidden",
              minWidth: 176,
              zIndex: 70,
              elevation: 12,
            }}
          >
            <TouchableOpacity onPress={() => { setShowOwnerMenu(false); openEditEvent(event); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1, borderColor: LUMA.border }}>
              <Ionicons name="pencil-outline" size={17} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setShowOwnerMenu(false); handleCancelEvent(); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1, borderColor: LUMA.border }}>
              <Ionicons name={event?.status === "cancelled" ? "refresh-outline" : "ban-outline"} size={17} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{event?.status === "cancelled" ? "Reopen" : "Cancel"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setShowOwnerMenu(false); setShowCheckinQR(true); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1, borderColor: LUMA.border }}>
              <Ionicons name="qr-code-outline" size={17} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Check-in QR</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setShowOwnerMenu(false); handleDelete(); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13 }}>
              <Ionicons name="trash-outline" size={17} color="#F87171" />
              <Text style={{ color: "#F87171", fontWeight: "700", fontSize: 14 }}>Delete</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : null}

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
                    <>
                        {/* Inset rounded banner */}
                        <View style={{ paddingHorizontal: H_PAD, marginBottom: 18 }}>
                          <View
                            style={{
                              width: BANNER_W,
                              height: BANNER_H,
                              borderRadius: 18,
                              overflow: "hidden",
                              backgroundColor: LUMA.surfaceAlt,
                            }}
                          >
                            {eventHero ? (
                              <Image source={{ uri: eventHero }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                            ) : eventMapUri ? (
                              <Image source={{ uri: eventMapUri }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                            ) : (
                              <LinearGradient
                                colors={["#1F1F26", "#121214"]}
                                style={{ width: "100%", height: "100%", alignItems: "center", justifyContent: "center" }}
                              >
                                <Image source={getCategoryBadge(event?.category)} style={{ width: 88, height: 88 }} resizeMode="contain" />
                              </LinearGradient>
                            )}
                          </View>
                        </View>

                        <View style={{ paddingHorizontal: H_PAD }}>
                        {/* Title */}
                        <Text
                          style={{
                            fontSize: 28,
                            fontFamily: fonts.oswaldBold,
                            color: "#fff",
                            marginBottom: 20,
                            lineHeight: 34,
                            letterSpacing: 0.2,
                          }}
                        >
                          {event?.title || "Event"}
                        </Text>

                        {/* Date / time row */}
                        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 18 }}>
                          <View
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: 12,
                              backgroundColor: "rgba(255,77,109,0.12)",
                              alignItems: "center",
                              justifyContent: "center",
                              marginRight: 12,
                            }}
                          >
                            <Ionicons name="calendar-outline" size={20} color={LUMA.heart} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: "#fff", fontSize: 15, fontFamily: fonts.semiBold }}>
                              {detailDateLabel || formatDateTime(event?.date, null) || "Date TBD"}
                            </Text>
                            {!!detailTimeLabel && (
                              <Text style={{ color: LUMA.textDim, fontSize: 13, marginTop: 2, fontFamily: fonts.regular }}>
                                {detailTimeLabel}{tzLabel ? ` ${tzLabel}` : ""}
                              </Text>
                            )}
                          </View>
                          {!!event?.date ? (
                            <TouchableOpacity onPress={() => openInGoogleCalendar(event)} hitSlop={10} style={navIconBtn}>
                              <Ionicons name="calendar-outline" size={22} color={LUMA.textDim} />
                            </TouchableOpacity>
                          ) : null}
                        </View>

                        {/* Location row */}
                        {!!event?.location && (
                          <TouchableOpacity
                            onPress={() => openInMaps(event.location)}
                            activeOpacity={0.85}
                            style={{ flexDirection: "row", alignItems: "center", marginBottom: 18 }}
                          >
                            <View
                              style={{
                                width: 40,
                                height: 40,
                                borderRadius: 12,
                                backgroundColor: "rgba(249,115,22,0.14)",
                                alignItems: "center",
                                justifyContent: "center",
                                marginRight: 12,
                              }}
                            >
                              <Ionicons name="location-outline" size={20} color={LUMA.avatarFallback} />
                            </View>
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <Text style={{ color: "#fff", fontSize: 15, fontFamily: fonts.semiBold }} numberOfLines={1}>
                                {event.location}
                              </Text>
                              <Text style={{ color: LUMA.textDim, fontSize: 13, marginTop: 2, fontFamily: fonts.regular }} numberOfLines={1}>
                                {event.location}
                                <Text style={{ color: LUMA.accent }}> See more</Text>
                              </Text>
                            </View>
                            <Ionicons name="map-outline" size={22} color={LUMA.textDim} />
                          </TouchableOpacity>
                        )}

                        {/* Host card */}
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            backgroundColor: LUMA.surface,
                            borderRadius: 16,
                            padding: 12,
                            marginBottom: 22,
                            borderWidth: 1,
                            borderColor: LUMA.border,
                          }}
                        >
                          {hostAvatar ? (
                            <Image
                              source={{ uri: hostAvatar }}
                              style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: LUMA.surfaceAlt }}
                            />
                          ) : (
                            <View
                              style={{
                                width: 48,
                                height: 48,
                                borderRadius: 24,
                                backgroundColor: LUMA.surfaceAlt,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Text style={{ color: "#fff", fontFamily: fonts.bold, fontSize: 16 }}>
                                {String(hostName || "H").charAt(0).toUpperCase()}
                              </Text>
                            </View>
                          )}
                          <View style={{ flex: 1, marginLeft: 12 }}>
                            <Text style={{ color: "#fff", fontSize: 16, fontFamily: fonts.bold }} numberOfLines={1}>
                              {hostName}
                            </Text>
                            <Text style={{ color: LUMA.textDim, fontSize: 13, marginTop: 2, fontFamily: fonts.regular }}>
                              {getCatConfig(event?.category).label}
                              {(event?.participants || []).length
                                ? ` · ${(event.participants || []).length} going`
                                : ""}
                            </Text>
                          </View>
                        </View>

                        {/* Event details */}
                        <View style={{ marginBottom: 22 }}>
                          <Text
                            style={{
                              color: "#fff",
                              fontSize: 16,
                              fontFamily: fonts.bold,
                              marginBottom: 8,
                              letterSpacing: 0.2,
                            }}
                          >
                            Event details
                          </Text>
                          {event?.description?.trim() ? (
                            <Text
                              style={{
                                color: LUMA.textDim,
                                fontSize: 14,
                                lineHeight: 22,
                                fontFamily: fonts.regular,
                              }}
                            >
                              {event.description.trim()}
                            </Text>
                          ) : (
                            <Text
                              style={{
                                color: LUMA.textFaint,
                                fontSize: 14,
                                lineHeight: 22,
                                fontFamily: fonts.regular,
                              }}
                            >
                              No description added yet.
                            </Text>
                          )}
                        </View>

                        {/* Hosting / Going stacks */}
                        {(() => {
                          const going = event?.participants || [];
                          const goingCount = going.length;
                          const hostCount = 1;
                          const stackColors = ["#F5A524", "#5B8DEF", "#7C5CFF", "#2DD4BF", "#F472B6"];
                          const AV_SIZE = 36;
                          const OVERLAP = 12;
                          const goingShown = going.slice(0, 4);
                          const goingExtra = Math.max(0, goingCount - goingShown.length);

                          const renderPersonAvatar = (uri, name, key, z, badge) => {
                            const initial = String(name || "?").trim().charAt(0).toUpperCase() || "?";
                            const color = stackColors[Math.abs(String(key).length) % stackColors.length];
                            return (
                              <View
                                key={key}
                                style={{
                                  marginLeft: z === 0 ? 0 : -OVERLAP,
                                  zIndex: 10 + z,
                                  width: AV_SIZE,
                                  height: AV_SIZE,
                                }}
                              >
                                {uri ? (
                                  <Image
                                    source={{ uri }}
                                    style={{
                                      width: AV_SIZE,
                                      height: AV_SIZE,
                                      borderRadius: AV_SIZE / 2,
                                      borderWidth: 2,
                                      borderColor: LUMA.bg,
                                      backgroundColor: LUMA.surfaceAlt,
                                    }}
                                  />
                                ) : (
                                  <View
                                    style={{
                                      width: AV_SIZE,
                                      height: AV_SIZE,
                                      borderRadius: AV_SIZE / 2,
                                      borderWidth: 2,
                                      borderColor: LUMA.bg,
                                      backgroundColor: color,
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <Text style={{ color: "#fff", fontSize: 13, fontFamily: fonts.bold }}>{initial}</Text>
                                  </View>
                                )}
                                {badge ? (
                                  <View
                                    style={{
                                      position: "absolute",
                                      right: -2,
                                      bottom: -2,
                                      width: 16,
                                      height: 16,
                                      borderRadius: 8,
                                      backgroundColor: "#3B82F6",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      borderWidth: 1.5,
                                      borderColor: LUMA.bg,
                                    }}
                                  >
                                    <Ionicons name="ribbon" size={9} color="#fff" />
                                  </View>
                                ) : null}
                              </View>
                            );
                          };

                          return (
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "flex-start",
                                marginBottom: 26,
                                gap: 28,
                              }}
                            >
                              <View style={{ flexShrink: 0, minWidth: 110 }}>
                                <Text style={{ color: "#fff", fontSize: 15, fontFamily: fonts.semiBold, marginBottom: 10 }}>
                                  Hosting {hostCount}
                                </Text>
                                <View style={{ flexDirection: "row", alignItems: "center" }}>
                                  {renderPersonAvatar(hostAvatar, hostName, "host", 0, true)}
                                </View>
                                <Text
                                  style={{
                                    color: LUMA.textDim,
                                    fontSize: 13,
                                    fontFamily: fonts.medium,
                                    marginTop: 8,
                                  }}
                                >
                                  Super Organizer
                                </Text>
                              </View>

                              <View style={{ flex: 1 }}>
                                <Text style={{ color: "#fff", fontSize: 15, fontFamily: fonts.semiBold, marginBottom: 10 }}>
                                  Going {goingCount}
                                </Text>
                                <View style={{ flexDirection: "row", alignItems: "center" }}>
                                  {goingShown.map((p, i) => {
                                    const profile = userProfiles[p.userId];
                                    return renderPersonAvatar(
                                      profile?.profilePicture,
                                      p.name || profile?.username || profile?.name,
                                      p.userId || `g-${i}`,
                                      i,
                                      false,
                                    );
                                  })}
                                  {goingExtra > 0 ? (
                                    <View
                                      style={{
                                        marginLeft: goingShown.length ? -OVERLAP : 0,
                                        zIndex: 20,
                                        width: AV_SIZE,
                                        height: AV_SIZE,
                                        borderRadius: AV_SIZE / 2,
                                        backgroundColor: LUMA.heart,
                                        borderWidth: 2,
                                        borderColor: LUMA.bg,
                                        alignItems: "center",
                                        justifyContent: "center",
                                      }}
                                    >
                                      <Text style={{ color: "#fff", fontSize: 11, fontFamily: fonts.bold }}>
                                        +{goingExtra}
                                      </Text>
                                    </View>
                                  ) : goingCount === 0 ? (
                                    <Text style={{ color: LUMA.textFaint, fontSize: 13, fontFamily: fonts.regular }}>
                                      Be the first
                                    </Text>
                                  ) : null}
                                </View>
                              </View>
                            </View>
                          );
                        })()}

                        {/* Location */}
                        {!!event?.location && (
                          <View style={{ marginBottom: 28 }}>
                            <Text
                              style={{
                                color: "#fff",
                                fontSize: 18,
                                fontFamily: fonts.bold,
                                marginBottom: 12,
                              }}
                            >
                              Location
                            </Text>
                            <TouchableOpacity
                              activeOpacity={0.9}
                              onPress={() => openInMaps(event.location)}
                              style={{
                                width: "100%",
                                height: 180,
                                borderRadius: 16,
                                overflow: "hidden",
                                backgroundColor: LUMA.surfaceAlt,
                                marginBottom: 14,
                              }}
                            >
                              {eventMapUri ? (
                                <Image
                                  source={{ uri: eventMapUri }}
                                  style={{ width: "100%", height: "100%" }}
                                  resizeMode="cover"
                                />
                              ) : (
                                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                                  <Ionicons name="map-outline" size={36} color={LUMA.textFaint} />
                                </View>
                              )}
                            </TouchableOpacity>
                            <Text
                              style={{
                                color: "#fff",
                                fontSize: 16,
                                fontFamily: fonts.bold,
                                marginBottom: 4,
                              }}
                              numberOfLines={2}
                            >
                              {String(event.location).split(",")[0].trim() || event.location}
                            </Text>
                            <Text
                              style={{
                                color: LUMA.textDim,
                                fontSize: 13,
                                lineHeight: 19,
                                fontFamily: fonts.regular,
                              }}
                            >
                              {event.location}
                            </Text>
                          </View>
                        )}

                        {/* Ad + remove ads */}
                        <View style={{ marginBottom: 28, alignItems: "center" }}>
                          <View
                            style={{
                              width: "100%",
                              height: 72,
                              borderRadius: 14,
                              backgroundColor: "#F3BA2F",
                              alignItems: "center",
                              justifyContent: "center",
                              overflow: "hidden",
                            }}
                          >
                            <Text style={{ color: "#111", fontFamily: fonts.bold, fontSize: 18, letterSpacing: 0.5 }}>
                              Binance
                            </Text>
                            <Text style={{ color: "rgba(0,0,0,0.55)", fontFamily: fonts.medium, fontSize: 11, marginTop: 2 }}>
                              Sponsored
                            </Text>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
                            <Ionicons name="information-circle-outline" size={15} color={LUMA.textDim} />
                            <Text style={{ color: LUMA.textDim, fontSize: 11, fontFamily: fonts.medium }}>
                              Remove ads
                            </Text>
                          </View>
                        </View>

                        {/* Photos */}
                        <View style={{ marginBottom: 28 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              marginBottom: 12,
                            }}
                          >
                            <Text style={{ color: "#fff", fontSize: 18, fontFamily: fonts.bold }}>Photos</Text>
                            <TouchableOpacity
                              onPress={handleAddPhoto}
                              disabled={uploadingPhoto || (!canParticipate && !isOwner)}
                              hitSlop={8}
                            >
                              {uploadingPhoto ? (
                                <ActivityIndicator size="small" color={LUMA.accent} />
                              ) : (
                                <Text
                                  style={{
                                    color: canParticipate || isOwner ? LUMA.accent : LUMA.textFaint,
                                    fontSize: 14,
                                    fontFamily: fonts.semiBold,
                                  }}
                                >
                                  Add photos
                                </Text>
                              )}
                            </TouchableOpacity>
                          </View>
                          {(event?.photos || []).length > 0 ? (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                              <View style={{ flexDirection: "row", gap: 10 }}>
                                {(event.photos || []).map((photo, index) => (
                                  <TouchableOpacity
                                    key={photo._id || photo.url}
                                    activeOpacity={0.9}
                                    onPress={() => {
                                      setPhotoViewerIndex(index);
                                      setPhotoViewerOpen(true);
                                      setTimeout(() => {
                                        photoViewerListRef.current?.scrollToIndex?.({
                                          index,
                                          animated: false,
                                        });
                                      }, 50);
                                    }}
                                    onLongPress={() => {
                                      if (isOwner || photo.uploadedBy === userId) handleDeletePhoto(photo._id);
                                    }}
                                    style={{
                                      width: 120,
                                      height: 120,
                                      borderRadius: 14,
                                      overflow: "hidden",
                                      backgroundColor: LUMA.surfaceAlt,
                                    }}
                                  >
                                    <Image
                                      source={{ uri: photo.url }}
                                      style={{ width: "100%", height: "100%" }}
                                      resizeMode="cover"
                                    />
                                  </TouchableOpacity>
                                ))}
                              </View>
                            </ScrollView>
                          ) : (
                            <View
                              style={{
                                borderWidth: 1.5,
                                borderStyle: "dashed",
                                borderColor: LUMA.border,
                                borderRadius: 16,
                                paddingVertical: 36,
                                paddingHorizontal: 20,
                                alignItems: "center",
                                backgroundColor: "rgba(255,255,255,0.02)",
                              }}
                            >
                              <Ionicons name="camera-outline" size={28} color={LUMA.textFaint} />
                              <Text
                                style={{
                                  color: LUMA.textDim,
                                  fontSize: 13,
                                  textAlign: "center",
                                  marginTop: 10,
                                  lineHeight: 19,
                                  fontFamily: fonts.regular,
                                }}
                              >
                                No photos for now! You&apos;ll see them here once they&apos;re added.
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Comments — locked until joined, then full thread */}
                        <View style={{ marginBottom: 12 }}>
                          {!canParticipate ? (
                            <>
                              <Text style={{ color: "#fff", fontSize: 22, fontFamily: fonts.bold, marginBottom: 6 }}>
                                Start the conversation
                              </Text>
                              <Text
                                style={{
                                  color: LUMA.textDim,
                                  fontSize: 13,
                                  lineHeight: 19,
                                  marginBottom: 16,
                                  fontFamily: fonts.regular,
                                }}
                              >
                                Communicate with event participants to ask questions or share information.
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                                {backendUser?.profilePicture ? (
                                  <Image
                                    source={{ uri: backendUser.profilePicture }}
                                    style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: LUMA.surfaceAlt }}
                                  />
                                ) : (
                                  <View
                                    style={{
                                      width: 40,
                                      height: 40,
                                      borderRadius: 20,
                                      backgroundColor: LUMA.avatarFallback,
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <Text style={{ color: "#111", fontFamily: fonts.bold, fontSize: 15 }}>
                                      {String(userName || "U").charAt(0).toUpperCase()}
                                    </Text>
                                  </View>
                                )}
                                <View style={{ flex: 1 }}>
                                  <Text style={{ color: LUMA.textDim, fontSize: 14, fontFamily: fonts.regular }}>
                                    Join this group to comment
                                  </Text>
                                  {!eventCancelled && !eventEnded && !eventFull ? (
                                    <TouchableOpacity
                                      onPress={handleJoin}
                                      disabled={joiningId === event?._id}
                                      hitSlop={8}
                                      style={{ marginTop: 4, alignSelf: "flex-start" }}
                                    >
                                      {joiningId === event?._id ? (
                                        <ActivityIndicator size="small" color={LUMA.accent} />
                                      ) : (
                                        <Text style={{ color: LUMA.accent, fontSize: 14, fontFamily: fonts.bold }}>
                                          Join group
                                        </Text>
                                      )}
                                    </TouchableOpacity>
                                  ) : (
                                    <Text style={{ color: LUMA.textFaint, fontSize: 13, marginTop: 4, fontFamily: fonts.medium }}>
                                      {eventCancelled
                                        ? "This event was cancelled"
                                        : eventEnded
                                          ? "This event has ended"
                                          : "This event is full"}
                                    </Text>
                                  )}
                                </View>
                              </View>
                            </>
                          ) : (
                            <>
                          <TouchableOpacity
                            onPress={() => openCommentSheet()}
                            activeOpacity={0.85}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              marginBottom: 18,
                              gap: 8,
                            }}
                          >
                            <Text style={{ color: "#fff", fontSize: 22, fontFamily: fonts.bold }}>
                              Comments
                            </Text>
                            <Text style={{ color: LUMA.textDim, fontSize: 16, fontFamily: fonts.medium }}>
                              {(event?.comments || []).length}
                            </Text>
                            <Ionicons name="chatbubbles-outline" size={18} color={LUMA.textDim} />
                          </TouchableOpacity>

                          {(event?.comments || []).length === 0 ? (
                            <Text
                              style={{
                                color: LUMA.textDim,
                                fontSize: 13,
                                lineHeight: 19,
                                marginBottom: 16,
                                fontFamily: fonts.regular,
                              }}
                            >
                              Communicate with event participants to ask questions or share information.
                            </Text>
                          ) : null}

                          {(() => {
                            const all = event?.comments || [];
                            const roots = all.filter((c) => !c.parentId);
                            const repliesByParent = {};
                            all.forEach((c) => {
                              if (!c.parentId) return;
                              const pid = String(c.parentId);
                              if (!repliesByParent[pid]) repliesByParent[pid] = [];
                              repliesByParent[pid].push(c);
                            });

                            const formatCommentTime = (createdAt) => {
                              const created = createdAt ? new Date(createdAt) : null;
                              if (!created || Number.isNaN(created.getTime())) return "";
                              return created.toLocaleString("en-GB", {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                hour: "numeric",
                                minute: "2-digit",
                                hour12: true,
                              });
                            };

                            const renderCommentRow = (c, { isReply = false } = {}) => {
                              const profile = userProfiles[c.userId];
                              const displayName = c.name || profile?.username || profile?.name || "Guest";
                              const avatarUri = profile?.profilePicture;
                              const timeLabel = formatCommentTime(c.createdAt);
                              const fullText = String(c.text || "");
                              const isLong = fullText.length > 140;
                              const isExpanded = !!expandedComments[c._id];
                              const shownText =
                                isLong && !isExpanded ? `${fullText.slice(0, 140).trimEnd()}…` : fullText;
                              const liked = !!c.likedByMe;
                              const likeCount =
                                Number(c.likeCount) ||
                                (Array.isArray(c.likes) ? c.likes.length : 0) ||
                                0;
                              const isMine = String(c.userId) === String(userId);
                              const canDelete = isMine || isOwner;
                              const av = isReply ? 28 : 40;
                              const threadReplies = repliesByParent[String(c._id)] || [];
                              const threadOpen = !!expandedThreads[c._id] || threadReplies.length <= 2;

                              return (
                                <View key={c._id} style={{ marginBottom: isReply ? 14 : 22 }}>
                                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: isReply ? 10 : 12 }}>
                                    {avatarUri ? (
                                      <Image
                                        source={{ uri: avatarUri }}
                                        style={{
                                          width: av,
                                          height: av,
                                          borderRadius: av / 2,
                                          backgroundColor: LUMA.surfaceAlt,
                                        }}
                                      />
                                    ) : (
                                      <View
                                        style={{
                                          width: av,
                                          height: av,
                                          borderRadius: av / 2,
                                          backgroundColor: LUMA.avatarFallback,
                                          alignItems: "center",
                                          justifyContent: "center",
                                        }}
                                      >
                                        <Text style={{ color: "#111", fontFamily: fonts.bold, fontSize: isReply ? 11 : 14 }}>
                                          {String(displayName).charAt(0).toUpperCase()}
                                        </Text>
                                      </View>
                                    )}

                                    <View style={{ flex: 1, zIndex: commentMenuId === c._id ? 20 : 1 }}>
                                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, position: "relative" }}>
                                        <Text
                                          style={{ color: "#fff", fontSize: isReply ? 13 : 14, fontFamily: fonts.bold, flexShrink: 1 }}
                                          numberOfLines={1}
                                        >
                                          {displayName}
                                        </Text>
                                        {!!timeLabel && (
                                          <Text
                                            style={{
                                              color: LUMA.textFaint,
                                              fontSize: 12,
                                              fontFamily: fonts.regular,
                                              flexShrink: 0,
                                            }}
                                            numberOfLines={1}
                                          >
                                            {timeLabel}
                                          </Text>
                                        )}
                                        <View style={{ flex: 1 }} />
                                        <TouchableOpacity
                                          onPress={() =>
                                            setCommentMenuId((prev) => (prev === c._id ? null : c._id))
                                          }
                                          hitSlop={10}
                                        >
                                          <Ionicons name="ellipsis-horizontal" size={16} color={LUMA.textDim} />
                                        </TouchableOpacity>

                                        {commentMenuId === c._id ? (
                                          <TouchableOpacity
                                            onPress={() => {
                                              setCommentMenuId(null);
                                              if (canDelete) handleDeleteComment(c._id);
                                              else handleReportComment(c._id);
                                            }}
                                            style={{
                                              position: "absolute",
                                              top: 22,
                                              right: 0,
                                              zIndex: 30,
                                              elevation: 8,
                                              backgroundColor: LUMA.surfaceAlt,
                                              borderRadius: 10,
                                              borderWidth: 1,
                                              borderColor: LUMA.border,
                                              paddingHorizontal: 14,
                                              paddingVertical: 10,
                                              minWidth: 96,
                                              shadowColor: "#000",
                                              shadowOpacity: 0.35,
                                              shadowRadius: 8,
                                              shadowOffset: { width: 0, height: 4 },
                                            }}
                                          >
                                            <Text
                                              style={{
                                                color: canDelete ? "#F87171" : "#fff",
                                                fontSize: 13,
                                                fontFamily: fonts.semiBold,
                                              }}
                                            >
                                              {canDelete ? "Delete" : "Report"}
                                            </Text>
                                          </TouchableOpacity>
                                        ) : null}
                                      </View>

                                      <Text
                                        style={{
                                          color: "#fff",
                                          fontSize: 14,
                                          lineHeight: 20,
                                          marginTop: 4,
                                          fontFamily: fonts.regular,
                                        }}
                                      >
                                        {isReply && c.replyToName ? (
                                          <Text style={{ color: LUMA.accent, fontFamily: fonts.semiBold }}>
                                            @{c.replyToName}{" "}
                                          </Text>
                                        ) : null}
                                        {shownText}
                                        {isLong ? (
                                          <Text
                                            onPress={() =>
                                              setExpandedComments((prev) => ({
                                                ...prev,
                                                [c._id]: !prev[c._id],
                                              }))
                                            }
                                            style={{ color: LUMA.textDim, fontFamily: fonts.medium }}
                                          >
                                            {isExpanded ? " See less" : " See more"}
                                          </Text>
                                        ) : null}
                                      </Text>

                                      <View
                                        style={{
                                          flexDirection: "row",
                                          alignItems: "center",
                                          gap: 16,
                                          marginTop: 10,
                                        }}
                                      >
                                        <TouchableOpacity
                                          onPress={() => handleToggleCommentLike(c._id)}
                                          disabled={likingCommentId === c._id}
                                          hitSlop={8}
                                          style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
                                        >
                                          <Ionicons
                                            name={liked ? "heart" : "heart-outline"}
                                            size={16}
                                            color={liked ? LUMA.heart : LUMA.textDim}
                                          />
                                          <Text style={{ color: LUMA.textDim, fontSize: 13, fontFamily: fonts.medium }}>
                                            {likeCount}
                                          </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                          onPress={() =>
                                            openCommentSheet({
                                              parentId: c.parentId || c._id,
                                              name: displayName,
                                            })
                                          }
                                          hitSlop={8}
                                        >
                                          <Text style={{ color: "#fff", fontSize: 13, fontFamily: fonts.bold }}>
                                            Reply
                                          </Text>
                                        </TouchableOpacity>
                                      </View>
                                    </View>
                                  </View>

                                  {!isReply && threadReplies.length > 0 ? (
                                    <View style={{ marginLeft: 20, marginTop: 12 }}>
                                      {!threadOpen ? (
                                        <TouchableOpacity
                                          onPress={() =>
                                            setExpandedThreads((prev) => ({ ...prev, [c._id]: true }))
                                          }
                                          style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}
                                        >
                                          <View style={{ width: 24, height: 1, backgroundColor: LUMA.border }} />
                                          <Text style={{ color: LUMA.textDim, fontSize: 13, fontFamily: fonts.semiBold }}>
                                            View {threadReplies.length} {threadReplies.length === 1 ? "reply" : "replies"}
                                          </Text>
                                        </TouchableOpacity>
                                      ) : (
                                        <>
                                          {threadReplies.map((r) => renderCommentRow(r, { isReply: true }))}
                                          {threadReplies.length > 2 ? (
                                            <TouchableOpacity
                                              onPress={() =>
                                                setExpandedThreads((prev) => ({ ...prev, [c._id]: false }))
                                              }
                                              style={{ marginTop: 2, marginBottom: 4 }}
                                            >
                                              <Text style={{ color: LUMA.textDim, fontSize: 13, fontFamily: fonts.semiBold }}>
                                                Hide replies
                                              </Text>
                                            </TouchableOpacity>
                                          ) : null}
                                        </>
                                      )}
                                    </View>
                                  ) : null}
                                </View>
                              );
                            };

                            return roots.map((c) => renderCommentRow(c, { isReply: false }));
                          })()}

                          <TouchableOpacity
                            onPress={() => openCommentSheet()}
                            activeOpacity={0.88}
                            style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}
                          >
                            {backendUser?.profilePicture ? (
                              <Image
                                source={{ uri: backendUser.profilePicture }}
                                style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: LUMA.surfaceAlt }}
                              />
                            ) : (
                              <View
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 18,
                                  backgroundColor: LUMA.avatarFallback,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <Text style={{ color: "#111", fontFamily: fonts.bold, fontSize: 14 }}>
                                  {String(userName || "U").charAt(0).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            <View
                              style={{
                                flex: 1,
                                justifyContent: "center",
                                backgroundColor: LUMA.surface,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor: LUMA.border,
                                paddingHorizontal: 14,
                                minHeight: 44,
                              }}
                            >
                              <Text style={{ color: LUMA.textFaint, fontSize: 14, fontFamily: fonts.regular }}>
                                Leave a comment...
                              </Text>
                            </View>
                          </TouchableOpacity>
                            </>
                          )}
                        </View>

                        {/* Similar events nearby */}
                        {similarEvents.length > 0 ? (
                          <View style={{ marginTop: 10, marginBottom: 28, marginHorizontal: -H_PAD }}>
                            <Text
                              style={{
                                color: "#fff",
                                fontSize: 20,
                                fontFamily: fonts.bold,
                                marginBottom: 14,
                                paddingHorizontal: H_PAD,
                              }}
                            >
                              Similar events nearby
                            </Text>
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={{ paddingHorizontal: H_PAD, gap: 14 }}
                            >
                              {similarEvents.map((ev) => {
                                const thumb =
                                  ev?.bannerUrl || ev?.photos?.[0]?.url || ev?.recap?.coverPhotoUrl || null;
                                const going = getParticipantCount(ev);
                                const host = ev?.creatorName || getHostDisplayName(ev);
                                const dateBit = formatEventDateLabel(ev?.date);
                                const timeBit = formatDetailClock(ev?.time);
                                const avatars = (ev.participants || []).slice(0, 3);
                                return (
                                  <TouchableOpacity
                                    key={ev._id}
                                    activeOpacity={0.9}
                                    onPress={() => router.push(`/events/${ev._id}`)}
                                    style={{ width: SIMILAR_CARD_W }}
                                  >
                                    <View
                                      style={{
                                        width: "100%",
                                        height: Math.round(SIMILAR_CARD_W * 0.58),
                                        borderRadius: 16,
                                        overflow: "hidden",
                                        backgroundColor: LUMA.surfaceAlt,
                                        marginBottom: 10,
                                      }}
                                    >
                                      {thumb ? (
                                        <Image
                                          source={{ uri: thumb }}
                                          style={{ width: "100%", height: "100%" }}
                                          resizeMode="cover"
                                        />
                                      ) : (
                                        <LinearGradient
                                          colors={["#1F1F26", "#121214"]}
                                          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
                                        >
                                          <Image
                                            source={getCategoryBadge(ev.category)}
                                            style={{ width: 64, height: 64 }}
                                            resizeMode="contain"
                                          />
                                        </LinearGradient>
                                      )}
                                      <View
                                        style={{
                                          position: "absolute",
                                          top: 10,
                                          right: 10,
                                          flexDirection: "row",
                                          gap: 8,
                                        }}
                                      >
                                        <TouchableOpacity
                                          onPress={(e) => {
                                            e?.stopPropagation?.();
                                            if (ev.shareId) {
                                              shareEventInvite({
                                                title: ev.title,
                                                eventTitle: ev.title,
                                                shareId: ev.shareId,
                                              }).catch(() => {});
                                            }
                                          }}
                                          style={{
                                            width: 34,
                                            height: 34,
                                            borderRadius: 17,
                                            backgroundColor: "rgba(0,0,0,0.45)",
                                            alignItems: "center",
                                            justifyContent: "center",
                                          }}
                                        >
                                          <Ionicons name="share-outline" size={16} color="#fff" />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                          onPress={async (e) => {
                                            e?.stopPropagation?.();
                                            if (!ev?._id) return;
                                            const was = !!similarSaved[ev._id];
                                            setSimilarSaved((prev) => ({ ...prev, [ev._id]: !was }));
                                            try {
                                              const res = await toggleEventLikeAPI(ev._id);
                                              if (typeof res?.liked === "boolean") {
                                                setSimilarSaved((prev) => ({ ...prev, [ev._id]: res.liked }));
                                              }
                                            } catch {
                                              setSimilarSaved((prev) => ({ ...prev, [ev._id]: was }));
                                            }
                                          }}
                                          style={{
                                            width: 34,
                                            height: 34,
                                            borderRadius: 17,
                                            backgroundColor: "rgba(0,0,0,0.45)",
                                            alignItems: "center",
                                            justifyContent: "center",
                                          }}
                                        >
                                          <Ionicons
                                            name={similarSaved[ev._id] ? "heart" : "heart-outline"}
                                            size={16}
                                            color={similarSaved[ev._id] ? LUMA.heart : "#fff"}
                                          />
                                        </TouchableOpacity>
                                      </View>
                                    </View>
                                    <Text
                                      style={{ color: "#fff", fontSize: 15, fontFamily: fonts.bold, lineHeight: 20 }}
                                      numberOfLines={2}
                                    >
                                      {ev.title}
                                    </Text>
                                    <Text
                                      style={{
                                        color: LUMA.textDim,
                                        fontSize: 12,
                                        marginTop: 4,
                                        fontFamily: fonts.regular,
                                      }}
                                      numberOfLines={1}
                                    >
                                      {[dateBit, timeBit].filter(Boolean).join(" · ")}
                                    </Text>
                                    <Text
                                      style={{
                                        color: LUMA.textDim,
                                        fontSize: 12,
                                        marginTop: 3,
                                        fontFamily: fonts.regular,
                                      }}
                                      numberOfLines={1}
                                    >
                                      by {host}
                                    </Text>
                                    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                                      {avatars.map((p, i) => {
                                        const profile = userProfiles[p.userId];
                                        const uri = profile?.profilePicture;
                                        const style = {
                                          width: 22,
                                          height: 22,
                                          borderRadius: 11,
                                          borderWidth: 1.5,
                                          borderColor: LUMA.bg,
                                          marginLeft: i === 0 ? 0 : -7,
                                          backgroundColor: LUMA.surfaceAlt,
                                        };
                                        return uri ? (
                                          <Image key={p.userId || i} source={{ uri }} style={style} />
                                        ) : (
                                          <View
                                            key={p.userId || i}
                                            style={[
                                              style,
                                              {
                                                backgroundColor: LUMA.avatarFallback,
                                                alignItems: "center",
                                                justifyContent: "center",
                                              },
                                            ]}
                                          >
                                            <Text style={{ color: "#111", fontSize: 9, fontFamily: fonts.bold }}>
                                              {String(p.name || "?").charAt(0).toUpperCase()}
                                            </Text>
                                          </View>
                                        );
                                      })}
                                      <Text
                                        style={{
                                          color: LUMA.textDim,
                                          fontSize: 12,
                                          marginLeft: avatars.length ? 8 : 0,
                                          fontFamily: fonts.medium,
                                        }}
                                      >
                                        {going} going
                                      </Text>
                                    </View>
                                  </TouchableOpacity>
                                );
                              })}
                            </ScrollView>
                          </View>
                        ) : null}

                        {/* Related topics */}
                        <View style={{ marginBottom: 28 }}>
                          <Text style={{ color: "#fff", fontSize: 20, fontFamily: fonts.bold, marginBottom: 12 }}>
                            Related topics
                          </Text>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                            {(RELATED_TOPICS_BY_CATEGORY[event?.category] || RELATED_TOPICS_BY_CATEGORY.other).map(
                              (topic) => (
                                <View
                                  key={topic}
                                  style={{
                                    borderWidth: 1,
                                    borderColor: "rgba(255,255,255,0.28)",
                                    borderRadius: 999,
                                    paddingHorizontal: 14,
                                    paddingVertical: 8,
                                  }}
                                >
                                  <Text style={{ color: "#fff", fontSize: 13, fontFamily: fonts.medium }}>
                                    {topic}
                                  </Text>
                                </View>
                              ),
                            )}
                          </View>
                        </View>

                        {/* Report event */}
                        <TouchableOpacity
                          onPress={handleReportEvent}
                          hitSlop={10}
                          style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}
                        >
                          <Ionicons name="flag-outline" size={16} color="#fff" />
                          <Text style={{ color: "#fff", fontSize: 14, fontFamily: fonts.semiBold }}>
                            Report event
                          </Text>
                        </TouchableOpacity>

                        </View>
                      </>
      </ScrollView>

      {/* Sticky Attend bar — Luma style */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: H_PAD,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 12) + 4,
          backgroundColor: LUMA.bg,
          borderTopWidth: 1,
          borderTopColor: "rgba(255,255,255,0.06)",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <Text style={{ color: "#fff", fontSize: 18, fontFamily: fonts.bold }}>Free</Text>
        <TouchableOpacity
          onPress={onStickyCta}
          disabled={(stickyCtaDisabled && !isJoinedSelected) || joiningId === event?._id || leavingId === event?._id}
          activeOpacity={0.9}
          style={{
            backgroundColor: isJoinedSelected || isOwner || eventCancelled || eventEnded || eventFull
              ? LUMA.surfaceAlt
              : "#FFFFFF",
            borderRadius: 999,
            paddingHorizontal: 28,
            paddingVertical: 14,
            minWidth: 132,
            alignItems: "center",
            opacity: joiningId === event?._id || leavingId === event?._id ? 0.7 : 1,
            borderWidth: isJoinedSelected || isOwner ? 1 : 0,
            borderColor: LUMA.border,
          }}
        >
          {joiningId === event?._id || leavingId === event?._id ? (
            <ActivityIndicator color={isJoinedSelected || isOwner ? "#fff" : "#111"} />
          ) : (
            <Text
              style={{
                color: isJoinedSelected || isOwner || eventCancelled || eventEnded || eventFull ? "#fff" : "#111",
                fontSize: 16,
                fontFamily: fonts.bold,
              }}
            >
              {stickyCtaLabel}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <Modal visible={showShareModal} transparent animationType="slide" hardwareAccelerated onRequestClose={() => setShowShareModal(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}>
          <TouchableOpacity style={{ position: "absolute", inset: 0, flex: 1 }} activeOpacity={1} onPress={() => setShowShareModal(false)} />
          <View style={[shareModalSheet, { position: "absolute", left: 0, right: 0, bottom: 0 }]}>
            <View style={{ width: 40, height: 4, backgroundColor: T.border, borderRadius: 2, alignSelf: "center", marginBottom: 20 }} />
            <Text style={{ fontSize: 20, fontWeight: "800", color: T.text, marginBottom: 4 }}>Share Event</Text>
            <Text style={{ fontSize: 13, color: T.textMuted, marginBottom: 20 }} numberOfLines={1}>{event?.title}</Text>

            <View style={{ alignItems: "center", marginBottom: 20 }}>
              <View style={{ backgroundColor: "#fff", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: T.border }}>
                {shareEventLink ? <QRCode value={shareEventLink} size={180} /> : null}
              </View>
              <Text style={{ color: T.textMuted, fontSize: 12, marginTop: 10, textAlign: "center" }}>
                Scan to join <Text style={{ fontWeight: "700", color: T.text }}>{event?.title}</Text>
              </Text>
            </View>

            <View style={{ backgroundColor: T.surfaceAlt, borderRadius: 12, padding: 12, marginBottom: 20, borderWidth: 1, borderColor: T.border }}>
              <Text style={{ color: T.textDim, fontSize: 12, fontFamily: "monospace" }} numberOfLines={2}>{shareEventLink}</Text>
            </View>

            <View style={{ flexDirection: "row", gap: 12, marginTop: 4 }}>
              <TouchableOpacity onPress={() => setShowShareModal(false)}
                style={{ flex: 1, backgroundColor: T.surfaceAlt, borderRadius: 14, paddingVertical: 14, alignItems: "center" }}>
                <Text style={{ fontWeight: "600", color: T.textDim, fontSize: 15 }}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleNativeShare}
                style={{ flex: 1, backgroundColor: T.isDark ? "#081126" : T.accent, borderRadius: 14, paddingVertical: 14, alignItems: "center", justifyContent: "center", minHeight: 48, shadowColor: "#081126", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 }}>
                <Text style={{ fontWeight: "700", color: T.isDark ? "#9AEA62" : T.onAccent, fontSize: 15 }}>Share Link</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      {/* ── Check-in QR Modal ── */}
      <Modal visible={showCheckinQR} transparent animationType="slide" hardwareAccelerated onRequestClose={() => setShowCheckinQR(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)" }}>
          <TouchableOpacity style={{ position: "absolute", inset: 0 }} activeOpacity={1} onPress={() => setShowCheckinQR(false)} />
          <View style={[shareModalSheet, { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" }]}>
            <View style={{ width: 40, height: 4, backgroundColor: T.border, borderRadius: 2, alignSelf: "center", marginBottom: 20 }} />
            <Text style={{ fontSize: 20, fontWeight: "800", color: T.text, marginBottom: 6 }}>Check-in QR</Text>
            <Text style={{ fontSize: 13, color: T.textMuted, marginBottom: 20, textAlign: "center" }}>Show this QR code at the event entrance. Scan attendees in.</Text>
            <View style={{ backgroundColor: "#fff", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: T.border, marginBottom: 16 }}>
              {event?.shareId ? <QRCode value={`checkin:${event._id}:${event.shareId}`} size={200} /> : null}
            </View>
            <Text style={{ color: T.textMuted, fontSize: 12, textAlign: "center", marginBottom: 20 }}>
              Each attendee scan confirms their attendance at {event?.title}
            </Text>
            <TouchableOpacity onPress={() => setShowCheckinQR(false)}
              style={{ width: "100%", backgroundColor: "#0B1324", borderRadius: 14, paddingVertical: 14, alignItems: "center" }}>
              <Text style={{ color: T.isDark ? "#BAF072" : "#FFFFFF", fontWeight: "700", fontSize: 15 }}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* ── Full-screen photo viewer ── */}
      <Modal
        visible={photoViewerOpen}
        transparent
        animationType="fade"
        hardwareAccelerated
        onRequestClose={() => setPhotoViewerOpen(false)}
        statusBarTranslucent
      >
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          <StatusBar backgroundColor="#000" barStyle="light-content" />
          <View
            style={{
              position: "absolute",
              top: insets.top + 8,
              left: 12,
              right: 12,
              zIndex: 20,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
            pointerEvents="box-none"
          >
            <TouchableOpacity
              onPress={() => setPhotoViewerOpen(false)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: "rgba(0,0,0,0.45)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </TouchableOpacity>
          </View>

          <FlatList
            ref={photoViewerListRef}
            data={event?.photos || []}
            keyExtractor={(item, i) => String(item._id || item.url || i)}
            horizontal
            pagingEnabled
            style={{ flex: 1 }}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={
              photoViewerIndex >= 0 && photoViewerIndex < (event?.photos || []).length
                ? photoViewerIndex
                : 0
            }
            getItemLayout={(_, index) => ({
              length: SCREEN_W,
              offset: SCREEN_W * index,
              index,
            })}
            onScrollToIndexFailed={(info) => {
              setTimeout(() => {
                photoViewerListRef.current?.scrollToIndex?.({
                  index: info.index,
                  animated: false,
                });
              }, 100);
            }}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
              if (idx >= 0 && idx !== photoViewerIndex) setPhotoViewerIndex(idx);
            }}
            renderItem={({ item }) => (
              <View
                style={{
                  width: SCREEN_W,
                  height: SCREEN_H,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Image
                  source={{ uri: item.url }}
                  style={{
                    width: SCREEN_W,
                    height: SCREEN_H * 0.72,
                  }}
                  resizeMode="contain"
                />
              </View>
            )}
          />

          {(() => {
            const current = (event?.photos || [])[photoViewerIndex];
            if (!current) return null;
            const profile = current.uploadedBy ? userProfiles[current.uploadedBy] : null;
            const name =
              current.uploaderName || profile?.username || profile?.name || "Guest";
            const when = current.uploadedAt ? new Date(current.uploadedAt) : null;
            const whenLabel =
              when && !Number.isNaN(when.getTime())
                ? when.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
                : "";
            return (
              <View
                style={{
                  position: "absolute",
                  left: 16,
                  right: 16,
                  bottom: Math.max(insets.bottom, 12) + 12,
                }}
                pointerEvents="none"
              >
                <Text style={{ color: "#fff", fontSize: 14, fontFamily: fonts.semiBold }}>
                  {name}
                  {whenLabel ? (
                    <Text style={{ color: "rgba(255,255,255,0.55)", fontFamily: fonts.regular }}>
                      {" "}· {whenLabel}
                    </Text>
                  ) : null}
                </Text>
              </View>
            );
          })()}
        </View>
      </Modal>

      {/* ── Comment sheet ── */}
      <KeyboardBottomSheet
        visible={showCommentSheet}
        onClose={closeCommentSheet}
        scrollRef={commentSheetScrollRef}
        maxHeightRatio={0.72}
        contentPadding={16}
        sheetBackgroundColor="#1A1A1D"
        footerBorderColor="rgba(255,255,255,0.08)"
      >
        <View style={{ alignItems: "center", marginBottom: 8 }}>
          <View
            style={{
              width: 40,
              height: 4,
              borderRadius: 2,
              backgroundColor: "rgba(255,255,255,0.2)",
              marginBottom: 14,
            }}
          />
          <View
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <TouchableOpacity
              onPress={closeCommentSheet}
              hitSlop={10}
              style={{
                position: "absolute",
                left: 0,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: "rgba(255,255,255,0.08)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="close" size={18} color="#fff" />
            </TouchableOpacity>
            <Text style={{ color: "#fff", fontSize: 18, fontFamily: fonts.bold }}>
              {replyTarget ? "Reply" : "Comment"}
            </Text>
            {commentText.trim() ? (
              <TouchableOpacity
                onPress={handleAddComment}
                disabled={submittingAction}
                hitSlop={10}
                style={{
                  position: "absolute",
                  right: 0,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              >
                {submittingAction ? (
                  <ActivityIndicator size="small" color={LUMA.accent} />
                ) : (
                  <Text style={{ color: LUMA.accent, fontFamily: fonts.bold, fontSize: 15 }}>Post</Text>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {replyTarget ? (
          <View
            style={{
              marginTop: 14,
              marginBottom: 4,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "rgba(124,92,255,0.12)",
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              gap: 8,
            }}
          >
            <Ionicons name="return-down-forward-outline" size={16} color={LUMA.accent} />
            <Text style={{ color: LUMA.textDim, fontSize: 13, fontFamily: fonts.regular, flex: 1 }}>
              Replying to{" "}
              <Text style={{ color: LUMA.accent, fontFamily: fonts.semiBold }}>@{replyTarget.name}</Text>
            </Text>
            <TouchableOpacity onPress={() => setReplyTarget(null)} hitSlop={8}>
              <Ionicons name="close" size={16} color={LUMA.textDim} />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, marginTop: 18, minHeight: 120 }}>
          {backendUser?.profilePicture ? (
            <Image
              source={{ uri: backendUser.profilePicture }}
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: LUMA.surfaceAlt }}
            />
          ) : (
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: LUMA.avatarFallback,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#111", fontFamily: fonts.bold, fontSize: 15 }}>
                {String(userName || "U").charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <TextInput
            ref={commentInputRef}
            value={commentText}
            onChangeText={setCommentText}
            placeholder="Leave a comment..."
            placeholderTextColor={LUMA.textFaint}
            multiline
            autoFocus={showCommentSheet}
            style={{
              flex: 1,
              color: "#fff",
              fontSize: 16,
              fontFamily: fonts.regular,
              minHeight: 100,
              textAlignVertical: "top",
              paddingTop: 8,
            }}
            editable={canParticipate || isOwner}
            onSubmitEditing={handleAddComment}
            blurOnSubmit={false}
          />
        </View>
      </KeyboardBottomSheet>

      {/* ── Edit Event Modal (matches Create form) ── */}
      <KeyboardBottomSheet
        visible={showEditEvent}
        onClose={() => {
          setShowEditEvent(false);
          setEditBannerAsset(null);
        }}
        scrollRef={editScrollRef}
        maxHeightRatio={0.92}
        sheetBackgroundColor={LUMA.bg}
        footerBorderColor="rgba(255,255,255,0.08)"
        footer={(
          <TouchableOpacity
            onPress={handleEditEvent}
            disabled={savingEdit}
            style={{
              backgroundColor: LUMA.accent,
              borderRadius: 999,
              paddingVertical: 16,
              alignItems: "center",
              opacity: savingEdit ? 0.6 : 1,
            }}
          >
            {savingEdit ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontFamily: fonts.bold, fontSize: 16 }}>
                Save changes
              </Text>
            )}
          </TouchableOpacity>
        )}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 18,
          }}
        >
          <Text
            style={{
              fontSize: 26,
              fontFamily: fonts.oswaldBold,
              color: "#fff",
              letterSpacing: 0.3,
            }}
          >
            Edit event
          </Text>
          <TouchableOpacity
            onPress={() => {
              setShowEditEvent(false);
              setEditBannerAsset(null);
            }}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: "#2A2A2E",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="close" size={18} color="#fff" />
          </TouchableOpacity>
        </View>

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>BANNER</Text>
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={pickEditBanner}
          style={{
            height: 168,
            borderRadius: 18,
            overflow: "hidden",
            backgroundColor: "#1A1A1D",
            borderWidth: 1.5,
            borderColor: editBannerAsset ? LUMA.accent : "#2E2E33",
            borderStyle: editBannerAsset ? "solid" : "dashed",
            marginBottom: 18,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {editBannerAsset?.uri ? (
            <>
              <Image
                source={{ uri: editBannerAsset.uri }}
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                resizeMode="cover"
              />
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  backgroundColor: "rgba(0,0,0,0.55)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ color: "#fff", fontSize: 13, fontFamily: fonts.semiBold }}>
                  Change banner
                </Text>
                <TouchableOpacity
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    setEditBannerAsset(null);
                  }}
                  hitSlop={10}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: "rgba(255,255,255,0.15)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="trash-outline" size={14} color="#fff" />
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <View style={{ alignItems: "center", paddingHorizontal: 24 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: "rgba(124,92,255,0.18)",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 10,
                }}
              >
                <Ionicons name="image-outline" size={24} color={LUMA.accent} />
              </View>
              <Text style={{ color: "#fff", fontSize: 15, fontFamily: fonts.semiBold }}>
                Add banner / thumbnail
              </Text>
              <Text
                style={{
                  color: "#8B8B93",
                  fontSize: 12,
                  fontFamily: fonts.regular,
                  marginTop: 4,
                  textAlign: "center",
                }}
              >
                16:9 cover image shown on Explore & Home cards
              </Text>
            </View>
          )}
        </TouchableOpacity>

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>TITLE *</Text>
        <TextInput
          value={editForm.title}
          onChangeText={(v) => setEditForm((p) => ({ ...p, title: v }))}
          style={[
            styles.input,
            {
              backgroundColor: "#1A1A1D",
              borderColor: "#2E2E33",
              borderRadius: 14,
              color: "#fff",
              fontFamily: fonts.regular,
            },
          ]}
          placeholder="Give your event a name"
          placeholderTextColor="#6B6B72"
        />

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>DESCRIPTION</Text>
        <TextInput
          value={editForm.description}
          onChangeText={(v) => setEditForm((p) => ({ ...p, description: v }))}
          style={[
            styles.input,
            {
              minHeight: 88,
              textAlignVertical: "top",
              backgroundColor: "#1A1A1D",
              borderColor: "#2E2E33",
              borderRadius: 14,
              color: "#fff",
              fontFamily: fonts.regular,
            },
          ]}
          placeholder="What's this event about?"
          placeholderTextColor="#6B6B72"
          multiline
        />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>DATE *</Text>
            <TouchableOpacity
              onPress={() => setEditShowDatePicker(true)}
              style={[
                styles.input,
                {
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  backgroundColor: "#1A1A1D",
                  borderColor: "#2E2E33",
                  borderRadius: 14,
                },
              ]}
            >
              <Text
                style={{
                  color: editForm.date ? "#fff" : "#6B6B72",
                  fontSize: 15,
                  fontFamily: fonts.regular,
                }}
              >
                {editForm.date ? formatEventDateLabel(editForm.date) : "Select date"}
              </Text>
              <Ionicons name="calendar-outline" size={18} color="#8B8B93" />
            </TouchableOpacity>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>TIME</Text>
            <TouchableOpacity
              onPress={() => setEditShowTimePicker(true)}
              style={[
                styles.input,
                {
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  backgroundColor: "#1A1A1D",
                  borderColor: "#2E2E33",
                  borderRadius: 14,
                },
              ]}
            >
              <Text
                style={{
                  color: editTimeDisplay ? "#fff" : "#6B6B72",
                  fontSize: 15,
                  fontFamily: fonts.regular,
                }}
              >
                {editTimeDisplay || "Select time"}
              </Text>
              <Ionicons name="time-outline" size={18} color="#8B8B93" />
            </TouchableOpacity>
          </View>
        </View>

        {editShowDatePicker && (
          <View
            style={{
              backgroundColor: "#1A1A1D",
              borderRadius: 16,
              marginBottom: 14,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: "#2E2E33",
            }}
          >
            <DateTimePicker
              value={editPickerDate}
              mode="date"
              display={Platform.OS === "ios" ? "inline" : "default"}
              minimumDate={new Date()}
              themeVariant={isDark ? "dark" : "light"}
              accentColor={LUMA.accent}
              onChange={(e, d) => {
                if (Platform.OS === "android") setEditShowDatePicker(false);
                if (e.type === "dismissed") return;
                if (d) {
                  setEditPickerDate(d);
                  const yyyy = d.getFullYear();
                  const mm = String(d.getMonth() + 1).padStart(2, "0");
                  const dd = String(d.getDate()).padStart(2, "0");
                  setEditForm((p) => ({ ...p, date: `${yyyy}-${mm}-${dd}` }));
                }
              }}
            />
            {Platform.OS === "ios" && (
              <TouchableOpacity
                onPress={() => setEditShowDatePicker(false)}
                style={{
                  backgroundColor: LUMA.accent,
                  margin: 12,
                  borderRadius: 999,
                  paddingVertical: 12,
                  alignItems: "center",
                }}
              >
                <Text style={{ color: "#fff", fontFamily: fonts.bold }}>Done</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {editShowTimePicker && (
          <View
            style={{
              backgroundColor: "#1A1A1D",
              borderRadius: 16,
              marginBottom: 14,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: "#2E2E33",
            }}
          >
            <DateTimePicker
              value={editPickerDate}
              mode="time"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              is24Hour={false}
              themeVariant={isDark ? "dark" : "light"}
              accentColor={LUMA.accent}
              onChange={(e, d) => {
                if (Platform.OS === "android") setEditShowTimePicker(false);
                if (e.type === "dismissed") return;
                if (d) {
                  setEditPickerDate(d);
                  const hh = d.getHours();
                  const min = d.getMinutes();
                  const hours12 = hh % 12 || 12;
                  const ampm = hh < 12 ? "AM" : "PM";
                  setEditTimeDisplay(
                    `${String(hours12).padStart(2, "0")}:${String(min).padStart(2, "0")} ${ampm}`,
                  );
                  setEditForm((p) => ({
                    ...p,
                    time: `${String(hh).padStart(2, "0")}:${String(min).padStart(2, "0")}`,
                  }));
                }
              }}
            />
            {Platform.OS === "ios" && (
              <TouchableOpacity
                onPress={() => setEditShowTimePicker(false)}
                style={{
                  backgroundColor: LUMA.accent,
                  margin: 12,
                  borderRadius: 999,
                  paddingVertical: 12,
                  alignItems: "center",
                }}
              >
                <Text style={{ color: "#fff", fontFamily: fonts.bold }}>Done</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>LOCATION</Text>
        <GooglePlacesInput
          value={editForm.location}
          onSelect={(v, coords) =>
            setEditForm((p) => ({ ...p, location: v, coordinates: coords || null }))
          }
          placeholder="Venue / address"
          textColor="#FFFFFF"
          placeholderTextColor="#6B6B72"
          inputStyle={{
            backgroundColor: "#1A1A1D",
            borderWidth: 1,
            borderColor: "#2E2E33",
            borderRadius: 14,
          }}
          containerStyle={{ marginBottom: 14 }}
        />

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>CATEGORY</Text>
        <CategoryPicker
          value={editForm.category}
          onChange={(v) => setEditForm((p) => ({ ...p, category: v }))}
          theme={T}
        />

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>
          MAX PARTICIPANTS
        </Text>
        <TextInput
          value={editForm.maxParticipants}
          onChangeText={(v) => setEditForm((p) => ({ ...p, maxParticipants: v }))}
          style={[
            styles.input,
            {
              backgroundColor: "#1A1A1D",
              borderColor: "#2E2E33",
              borderRadius: 14,
              color: "#fff",
              fontFamily: fonts.regular,
              marginBottom: 20,
            },
          ]}
          placeholder="Default 50"
          placeholderTextColor="#6B6B72"
          keyboardType="number-pad"
        />
      </KeyboardBottomSheet>
    </SafeAreaView>
  );
}
