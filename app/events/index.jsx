import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import LottieView from "lottie-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  FlatList,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSectionBackStack } from "@/lib/useSectionBackStack";
import * as Location from "expo-location";
import { LinearGradient } from "expo-linear-gradient";
import GooglePlacesInput from "@/components/GooglePlacesInput";
import KeyboardBottomSheet, { scrollSheetToField } from "@/components/KeyboardBottomSheet";
import { formatLocationFromGeocode } from "@/lib/formatLocation";
import { goBackTo, getBackToParam, BACK_TO_HOME } from "@/lib/navigationBack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  createEventAPI,
  deleteEventAPI,
  getEventByShareIdAPI,
  getEventsAPI,
  getMyEventsAPI,
  getJoinedEventsAPI,
  getLikedEventsAPI,
  getEventNotificationsAPI,
  getNearbyEventsAPI,
  joinEventAPI,
  leaveEventAPI,
  toggleEventLikeAPI,
} from "@/services/EventApi";
import { getUsersByIdsAPI } from "@/services/AuthApi";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { extractEventShareId, shareEventInvite } from "@/lib/shareLinks";
import { clearUpcomingCache } from "@/lib/homeUpcomingCache";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import * as FileSystem from "expo-file-system/legacy";
import { scanReceiptAPI } from "@/services/TriCountApi";
import EventsHome, {
  LUMA,
  buildGroupsFromEvents,
  groupEventsByDay,
} from "@/components/events/EventsHome";
import EventsExplore from "@/components/events/EventsExplore";
import EventsNotifications, {
  mapEventFeedNotifications,
} from "@/components/events/EventsNotifications";
import EventsMessages from "@/components/events/EventsMessages";
import EventsChatScreen from "@/components/events/EventsChatScreen";
import EventsComposeSheet from "@/components/events/EventsComposeSheet";
import EventsMessagesInbox from "@/components/events/EventsMessagesInbox";
import { buildEventDmContacts } from "@/lib/eventDmContacts";
import {
  getOrCreateDmConversationAPI,
  listArchivedDmConversationsAPI,
  listDmConversationsAPI,
  unarchiveDmConversationAPI,
} from "@/services/EventsDmApi";
import { MESSAGE_API_URL } from "@/config/api";
import { getAccessToken } from "@/lib/tokenStorage";
import { io } from "socket.io-client";
import { fonts } from "@/constants/typography";
import {
  buildEventRecurrence,
  buildEventSections,
  CategoryPicker,
  chunkPairs,
  FieldErrorText,
  formatEventDateLabel,
  getErrorMessage,
  getEventsTheme,
  isEventCancelled,
  isEventEnded,
  isEventFull,
  isEventOwner,
  isEventPastOrInactive,
  isUserJoinedEvent,
  parseCreateFormApiErrors,
  parseJoinBlockReason,
  sortEventsForDisplay,
  validateCreateForm,
} from "@/lib/eventPageHelpers";
import { getEventStyles } from "@/lib/eventPageStyles";
import {
  applySavedToggle,
  buildSavedEventsCatalog,
  computeHomeFilterCounts,
  getEventId,
  isHomeFilterKey,
  JOINED_GROUPS_LABEL,
  savedIdsFromEvents,
  selectHomeFilterEvents,
  uniqueEventsById,
} from "@/lib/eventHomeFilters";


export default function EventsPage() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const backTo = getBackToParam(params);
  const insets = useSafeAreaInsets();
  const { backendUser, isSignedIn } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = getEventsTheme(isDark);
  const styles = getEventStyles(T);
  // Prefer canonical auth userId first (matches createdBy/userId fields in APIs).
  const userId = backendUser?.userId || backendUser?.id || backendUser?._id || "";
  const userName = backendUser?.username || backendUser?.name || backendUser?.email || "User";
  const rawShareId = Array.isArray(params.shareId) ? params.shareId[0] : params.shareId;
  const shareIdParam = typeof rawShareId === "string" ? rawShareId.trim() : "";
  const rawEventId = Array.isArray(params.eventId) ? params.eventId[0] : params.eventId;
  const eventIdParam = typeof rawEventId === "string" ? rawEventId.trim() : "";

  const [events, setEvents] = useState([]);
  const [myEvents, setMyEvents] = useState([]);
  const [nearbyEvents, setNearbyEvents] = useState([]);
  const [joinedEvents, setJoinedEvents] = useState([]);
  const [eventInbox, setEventInbox] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const searchTimer = useRef(null);
  const handledShareIdRef = useRef("");
  const handledEventIdRef = useRef("");
  const createScrollRef = useRef(null);
  const detailsScrollRef = useRef(null);
  const editScrollRef = useRef(null);
  const createLocationY = useRef(0);
  const createMaxParticipantsY = useRef(0);

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joiningId, setJoiningId] = useState(null);
  const [leavingId, setLeavingId] = useState(null);
  const [userProfiles, setUserProfiles] = useState({});
  const [userLocation, setUserLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState("loading");

  // Details tabs

  // Photo gallery

  // Announcements

  // Recap

  // Edit event

  // Category filter
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Luma-style home: filter chips + bottom nav + saved hearts
  // "Groups" = hosts of events you've joined (events-only, not teams)
  const [eventFilter, setEventFilter] = useState("yours");
  /** Canonical liked/saved events from API + optimistic toggles. */
  const [savedEvents, setSavedEvents] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const savedEventIds = useMemo(() => savedIdsFromEvents(savedEvents), [savedEvents]);

  // Cancellation

  // Share QR modal

  // Check-in QR

  // Join by QR / link
  const [showJoinEvent, setShowJoinEvent] = useState(false);
  const [joinEventTab, setJoinEventTab] = useState("scan");
  const [joinEventUrl, setJoinEventUrl] = useState("");
  const [joiningEvent, setJoiningEvent] = useState(false);
  const [eventScanned, setEventScanned] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [form, setForm] = useState({
    title: "",
    description: "",
    date: "",
    time: "",
    location: "",
    coordinates: null,
    category: "social event",
    maxParticipants: "50",
    recurrence: { type: "none", endDate: "" },
  });
  /** Cover image picked before create — uploaded as first gallery photo after save. */
  const [bannerAsset, setBannerAsset] = useState(null);
  /** Edit-form banner: { uri, mimeType?, existing? } */

  const [pickerDate, setPickerDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [timeDisplay, setTimeDisplay] = useState("");
  const [createFormErrors, setCreateFormErrors] = useState({});
  const [joinBlockedReason, setJoinBlockedReason] = useState(null);

  // Meetup-style DMs
  const [dmConversations, setDmConversations] = useState([]);
  const [dmArchived, setDmArchived] = useState([]);
  const [dmLoading, setDmLoading] = useState(false);
  const [dmRefreshing, setDmRefreshing] = useState(false);
  const [showCompose, setShowCompose] = useState(false);
  const [showDmInbox, setShowDmInbox] = useState(false);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [activeDm, setActiveDm] = useState(null);
  const [dmSocket, setDmSocket] = useState(null);
  const dmSocketRef = useRef(null);

  const leaveEvents = useCallback(() => {
    goBackTo(router, backTo, BACK_TO_HOME);
  }, [router, backTo]);

  const interceptEventsBack = useCallback(() => {
    if (activeDm) {
      setActiveDm(null);
      return true;
    }
    if (showCompose) {
      setShowCompose(false);
      return true;
    }
    if (showDmInbox) {
      setShowDmInbox(false);
      return true;
    }
    if (showCreate) {
      setShowCreate(false);
      return true;
    }
    if (showJoinEvent) {
      setShowJoinEvent(false);
      return true;
    }
    if (selectedGroupId) {
      setSelectedGroupId(null);
      return true;
    }
    return false;
  }, [activeDm, showCompose, showDmInbox, showCreate, showJoinEvent, selectedGroupId]);

  const { activeTab: eventsNavTab, openTab: setEventsNavTab } = useSectionBackStack({
    initialTab: "home",
    onLeave: leaveEvents,
    interceptBack: interceptEventsBack,
  });

  const fetchAll = useCallback(async () => {
    if (!isSignedIn) return;

    try {
      const params = { limit: 50 };
      if (search.trim()) params.search = search.trim();

      const [allRes, myRes, joinedRes, likedRes] = await Promise.allSettled([
        getEventsAPI(params),
        getMyEventsAPI(),
        getJoinedEventsAPI(),
        getLikedEventsAPI(),
      ]);
      const allEvents = allRes.status === "fulfilled" ? (allRes.value.events || allRes.value.data || []) : [];
      const myEventsData = myRes.status === "fulfilled" ? (myRes.value.events || myRes.value.data || []) : [];
      const joinedEventsData = joinedRes.status === "fulfilled" ? (joinedRes.value.events || joinedRes.value.data || []) : [];
      const likedEventsData = likedRes.status === "fulfilled" ? (likedRes.value.events || likedRes.value.data || []) : [];

      if (allRes.status === "fulfilled") setEvents(allEvents);
      if (myRes.status === "fulfilled") setMyEvents(myEventsData);
      if (joinedRes.status === "fulfilled") setJoinedEvents(joinedEventsData);

      setSavedEvents(
        buildSavedEventsCatalog({
          likedEvents: likedEventsData,
          candidateEvents: [...allEvents, ...myEventsData, ...joinedEventsData],
        }),
      );

      const ids = new Set();
      [...allEvents, ...myEventsData, ...joinedEventsData].forEach((ev) => {
        (ev.participants || []).forEach((p) => p.userId && ids.add(p.userId));
        const creatorId =
          typeof ev?.createdBy === "object"
            ? ev.createdBy?._id || ev.createdBy?.id || ev.createdBy?.userId
            : ev?.createdBy;
        if (creatorId) ids.add(String(creatorId));
      });
      if (ids.size > 0) {
        try {
          const profiles = await getUsersByIdsAPI([...ids]);
          setUserProfiles((prev) => ({ ...prev, ...profiles }));
        } catch {}
      }
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, search]);

  useEffect(() => {
    if (!isSignedIn) return;
    fetchAll();
  }, [fetchAll, isSignedIn]);

  // Refresh after joining from event details so "Your groups" updates immediately
  useFocusEffect(
    useCallback(() => {
      if (!isSignedIn) return undefined;
      fetchAll();
      return undefined;
    }, [fetchAll, isSignedIn]),
  );

  useEffect(() => {
    if (!isSignedIn) {
      setEventInbox([]);
      return;
    }
    fetchEventNotifications();
  }, [fetchEventNotifications, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn || eventsNavTab !== "notifications") return;
    fetchEventNotifications();
  }, [eventsNavTab, fetchEventNotifications, isSignedIn]);

  const fetchDmConversations = useCallback(async ({ soft = false } = {}) => {
    if (!isSignedIn) {
      setDmConversations([]);
      return;
    }
    if (soft) setDmRefreshing(true);
    else setDmLoading(true);
    try {
      const res = await listDmConversationsAPI();
      setDmConversations(res?.conversations || []);
    } catch {
      if (!soft) setDmConversations([]);
    } finally {
      setDmLoading(false);
      setDmRefreshing(false);
    }
  }, [isSignedIn]);

  const fetchArchivedDms = useCallback(async () => {
    if (!isSignedIn) {
      setDmArchived([]);
      return;
    }
    setInboxLoading(true);
    try {
      const res = await listArchivedDmConversationsAPI();
      setDmArchived(res?.conversations || []);
    } catch {
      setDmArchived([]);
    } finally {
      setInboxLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!isSignedIn) {
      setDmConversations([]);
      return;
    }
    fetchDmConversations();
  }, [fetchDmConversations, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn || eventsNavTab !== "messages") return;
    fetchDmConversations({ soft: true });
  }, [eventsNavTab, fetchDmConversations, isSignedIn]);

  // Realtime DM inbox updates via player-service socket
  useEffect(() => {
    if (!isSignedIn || !userId) return undefined;
    let cancelled = false;
    let socket;

    (async () => {
      try {
        const token = await getAccessToken();
        if (!token || cancelled) return;
        const socketBaseUrl = MESSAGE_API_URL.replace(/\/api\/v1\/messages\/?$/, "");
        socket = io(socketBaseUrl, {
          path: "/player-io",
          transports: ["websocket", "polling"],
          auth: { token },
        });
        dmSocketRef.current = socket;
        if (!cancelled) setDmSocket(socket);
        socket.on("connect", () => {
          socket.emit("authenticate", {
            name: userName,
            username: backendUser?.username,
            profileImage: backendUser?.profilePicture,
          });
          socket.emit("join-player-room", userId);
        });
        socket.on("new-dm", (payload) => {
          const conv = payload?.conversation;
          const message = payload?.message;
          if (conv?.id) {
            setDmConversations((prev) => {
              const without = prev.filter((c) => String(c.id) !== String(conv.id));
              return [conv, ...without];
            });
            setDmArchived((prev) => prev.filter((c) => String(c.id) !== String(conv.id)));
          } else if (message?.conversationId) {
            setDmConversations((prev) => {
              const idx = prev.findIndex((c) => String(c.id) === String(message.conversationId));
              if (idx < 0) {
                fetchDmConversations({ soft: true });
                return prev;
              }
              const next = [...prev];
              const row = {
                ...next[idx],
                preview: message.body,
                unread: String(message.senderId) !== String(userId),
                lastMessageAt: message.createdAt,
              };
              next.splice(idx, 1);
              return [row, ...next];
            });
          }
        });
      } catch {
        /* socket optional */
      }
    })();

    return () => {
      cancelled = true;
      if (socket) {
        socket.off("new-dm");
        socket.disconnect();
      }
      if (dmSocketRef.current === socket) dmSocketRef.current = null;
      setDmSocket(null);
    };
  }, [isSignedIn, userId, userName, backendUser?.username, backendUser?.profilePicture, fetchDmConversations]);

  const dmContacts = useMemo(
    () =>
      buildEventDmContacts({
        events: uniqueEventsById([...myEvents, ...joinedEvents, ...events]),
        userProfiles,
        currentUserId: userId,
      }),
    [myEvents, joinedEvents, events, userProfiles, userId]
  );

  const messagesUnread = useMemo(
    () => (dmConversations || []).some((c) => !!c.unread),
    [dmConversations]
  );

  const upsertDmConversation = useCallback((conversation) => {
    if (!conversation?.id) return;
    setDmConversations((prev) => {
      const without = prev.filter((c) => String(c.id) !== String(conversation.id));
      if (conversation.archived) return without;
      return [conversation, ...without];
    });
    setDmArchived((prev) => {
      const without = prev.filter((c) => String(c.id) !== String(conversation.id));
      if (conversation.archived) return [conversation, ...without];
      return without;
    });
  }, []);

  const openDmConversation = useCallback((conversation) => {
    if (!conversation) return;
    setActiveDm(conversation);
    setShowCompose(false);
    setShowDmInbox(false);
  }, []);

  const startDmWithContact = useCallback(
    async (contact) => {
      if (!contact?.userId) return;
      try {
        const res = await getOrCreateDmConversationAPI({
          otherUserId: contact.userId,
          otherName: contact.name,
          otherAvatar: contact.avatar,
          contextEventId: contact.contextEventId,
          myName: userName,
          myAvatar: backendUser?.profilePicture,
        });
        const conversation = res?.conversation;
        if (conversation) {
          upsertDmConversation({ ...conversation, archived: false });
          openDmConversation(conversation);
        }
      } catch (err) {
        Alert.alert("Couldn't start chat", getErrorMessage(err) || "Please try again.");
      }
    },
    [userName, backendUser?.profilePicture, upsertDmConversation, openDmConversation]
  );

  const openArchivedInbox = useCallback(async () => {
    setShowDmInbox(true);
    await fetchArchivedDms();
  }, [fetchArchivedDms]);

  const unarchiveDm = useCallback(
    async (conversation) => {
      if (!conversation?.id) return;
      try {
        const res = await unarchiveDmConversationAPI(conversation.id);
        const next = res?.conversation || { ...conversation, archived: false };
        upsertDmConversation(next);
      } catch {
        Alert.alert("Couldn't unarchive", "Please try again.");
      }
    },
    [upsertDmConversation]
  );

  useEffect(() => {
    if (!isSignedIn) return;

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          setLocationStatus("denied");
          return;
        }
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const [geo] = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
        const city = formatLocationFromGeocode(geo);
        setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude, city });
        setLocationStatus("granted");
      } catch {
        setLocationStatus("denied");
      }
    })();
  }, [isSignedIn]);

  const fetchNearbyEvents = useCallback(async (locationOverride = userLocation) => {
    if (
      !isSignedIn ||
      !locationOverride?.latitude ||
      !locationOverride?.longitude
    ) {
      setNearbyEvents([]);
      return [];
    }

    setNearbyLoading(true);

    try {
      const params = {
        lat: locationOverride.latitude,
        lng: locationOverride.longitude,
      };

      if (search.trim()) {
        params.search = search.trim();
      }

      const data = await getNearbyEventsAPI(params);
      const nextNearbyEvents = data?.events || data?.data || [];
      setNearbyEvents(nextNearbyEvents);

      const participantIds = new Set();
      nextNearbyEvents.forEach((eventItem) => {
        (eventItem.participants || []).forEach((participant) => {
          if (participant.userId) participantIds.add(participant.userId);
        });
      });

      if (participantIds.size > 0) {
        try {
          const profiles = await getUsersByIdsAPI([...participantIds]);
          setUserProfiles((prev) => ({ ...prev, ...profiles }));
        } catch {}
      }

      return nextNearbyEvents;
    } catch {
      const fallbackEvents = locationOverride?.city
        ? events.filter((eventItem) =>
            eventItem.location
              ?.toLowerCase()
              .includes(locationOverride.city.toLowerCase()),
          )
        : [];
      setNearbyEvents(fallbackEvents);
      return fallbackEvents;
    } finally {
      setNearbyLoading(false);
    }
  }, [events, isSignedIn, search, userLocation]);

  useEffect(() => {
    if (!isSignedIn || !userLocation?.latitude || !userLocation?.longitude) return;
    fetchNearbyEvents(userLocation);
  }, [fetchNearbyEvents, isSignedIn, userLocation]);

  const openInMaps = (address) => {
    const encoded = encodeURIComponent(address);
    const url =
      Platform.OS === "ios"
        ? `https://maps.apple.com/?q=${encoded}`
        : `https://www.google.com/maps/search/?api=1&query=${encoded}`;
    Linking.openURL(url).catch(() => Alert.alert("Error", "Could not open maps"));
  };


  const openEventDetails = useCallback((eventId) => {
    if (!eventId) return;
    router.push(`/events/${eventId}`);
  }, [router]);

  useEffect(() => {
    if (!isSignedIn || !eventIdParam || handledEventIdRef.current === eventIdParam) return;
    handledEventIdRef.current = eventIdParam;
    router.replace(`/events/${eventIdParam}`);
  }, [eventIdParam, isSignedIn, router]);

  useEffect(() => {
    if (!isSignedIn || !shareIdParam || handledShareIdRef.current === shareIdParam) return;
    handledShareIdRef.current = shareIdParam;
    (async () => {
      try {
        const data = await getEventByShareIdAPI(shareIdParam);
        const sharedEvent = data?.event || data;
        if (sharedEvent?._id) router.replace(`/events/${sharedEvent._id}`);
      } catch (err) {
        Alert.alert("Invite Error", getErrorMessage(err, "This event invite is no longer available."));
      }
    })();
  }, [isSignedIn, shareIdParam, router]);

  // Flash AI links: ?create=1 (+ prefill), ?section=notifications|messages, ?conversationId=…
  const handledLinkRef = useRef("");
  useEffect(() => {
    if (!isSignedIn) return;
    const one = (v) => (Array.isArray(v) ? v[0] : v);
    const text = (v, max) => (typeof one(v) === "string" ? one(v).trim().slice(0, max) : "");
    const key = [one(params.create), one(params.section), one(params.conversationId), one(params.title), one(params.date)].join("|");
    if (key === "||||" || handledLinkRef.current === key) return;
    handledLinkRef.current = key;

    const section = text(params.section, 20);
    if (section === "notifications" || section === "messages" || section === "explore") setEventsNavTab(section);

    const conversationId = text(params.conversationId, 40);
    if (/^[a-f0-9]{24}$/i.test(conversationId)) {
      setEventsNavTab("messages");
      setActiveDm({ id: conversationId, name: text(params.conversationName, 80) || "Chat", avatar: text(params.conversationAvatar, 500) || null });
    }

    if (one(params.create) !== "1") return;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(text(params.date, 10)) ? text(params.date, 10) : "";
    const timeMatch = text(params.time, 5).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    const max = parseInt(text(params.maxParticipants, 4), 10);
    const category = text(params.category, 40);
    setForm({
      title: text(params.title, 100),
      description: text(params.description, 1000),
      date,
      time: timeMatch ? timeMatch[0] : "",
      location: text(params.location, 200),
      coordinates: null,
      category: /^[a-z &-]{3,40}$/.test(category) ? category : "social event",
      maxParticipants: Number.isFinite(max) && max >= 2 ? String(Math.min(max, 1000)) : "50",
      recurrence: { type: "none", endDate: "" },
    });
    if (timeMatch) {
      const h = Number(timeMatch[1]);
      setTimeDisplay(`${String(h % 12 || 12).padStart(2, "0")}:${timeMatch[2]} ${h < 12 ? "AM" : "PM"}`);
    } else {
      setTimeDisplay("");
    }
    if (date) {
      const [y, m, d] = date.split("-").map(Number);
      setPickerDate(new Date(y, m - 1, d, timeMatch ? Number(timeMatch[1]) : 18, timeMatch ? Number(timeMatch[2]) : 0));
    }
    setCreateFormErrors({});
    setShowCreate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, params.create, params.section, params.conversationId, params.title, params.date]);

  const handleSearchChange = (text) => {
    setSearchInput(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setSearch(text), 400);
  };

  const fetchEventNotifications = useCallback(async () => {
    if (!isSignedIn) {
      setEventInbox([]);
      return [];
    }
    try {
      const res = await getEventNotificationsAPI({ limit: 80 });
      const list = res?.notifications || res?.data || [];
      setEventInbox(Array.isArray(list) ? list : []);
      return list;
    } catch {
      setEventInbox([]);
      return [];
    }
  }, [isSignedIn]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([
      fetchAll(),
      fetchEventNotifications(),
      userLocation?.latitude && userLocation?.longitude
        ? fetchNearbyEvents(userLocation)
        : Promise.resolve([]),
    ]);
    setRefreshing(false);
  };

  const resetForm = () => {
    setForm({
      title: "",
      description: "",
      date: "",
      time: "",
      location: "",
      coordinates: null,
      category: "social event",
      maxParticipants: "50",
      recurrence: { type: "none", endDate: "" },
    });
    setBannerAsset(null);
    setPickerDate(new Date());
    setTimeDisplay("");
    setCreateFormErrors({});
  };

  const prepareBannerAsset = async (uri, mimeType) => {
    // Resize + JPEG so uploads stay small and FileSystem/S3 always get readable bytes
    const manipulated = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1280 } }],
      {
        compress: 0.75,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      },
    );
    let base64 = manipulated.base64 || null;
    if (!base64 && manipulated.uri) {
      base64 = await FileSystem.readAsStringAsync(manipulated.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
    if (!base64) throw new Error("Could not encode banner image");
    return {
      uri: manipulated.uri || uri,
      mimeType: "image/jpeg",
      base64,
      existing: false,
      sourceMime: mimeType || "image/jpeg",
    };
  };

  const pickBannerAsset = async (setter) => {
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
    const asset = result.assets[0];
    try {
      const prepared = await prepareBannerAsset(asset.uri, asset.mimeType);
      setter(prepared);
    } catch {
      Alert.alert("Banner", "Could not process that image. Try a different photo.");
    }
  };

  const pickEventBanner = () => pickBannerAsset(setBannerAsset);

  const clearCreateFieldError = (field) => {
    setCreateFormErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const onDateChange = (event, selected) => {
    if (Platform.OS === "android") setShowDatePicker(false);
    if (event.type === "dismissed") return;
    if (selected) {
      setPickerDate(selected);
      const yyyy = selected.getFullYear();
      const mm = String(selected.getMonth() + 1).padStart(2, "0");
      const dd = String(selected.getDate()).padStart(2, "0");
      setForm((prev) => ({ ...prev, date: `${yyyy}-${mm}-${dd}` }));
      clearCreateFieldError("date");
    }
  };

  const onTimeChange = (event, selected) => {
    if (Platform.OS === "android") setShowTimePicker(false);
    if (event.type === "dismissed") return;
    if (selected) {
      setPickerDate(selected);
      const hh = String(selected.getHours()).padStart(2, "0");
      const min = String(selected.getMinutes()).padStart(2, "0");
      const hours12 = selected.getHours() % 12 || 12;
      const ampm = selected.getHours() < 12 ? "AM" : "PM";
      setTimeDisplay(`${String(hours12).padStart(2, "0")}:${min} ${ampm}`);
      setForm((prev) => ({ ...prev, time: `${hh}:${min}` }));
      clearCreateFieldError("time");
    }
  };

  const handleCreate = async () => {
    const fieldErrors = validateCreateForm(form, timeDisplay);
    if (Object.keys(fieldErrors).length > 0) {
      setCreateFormErrors(fieldErrors);
      if (fieldErrors.title) scrollSheetToField(createScrollRef, 0);
      else if (fieldErrors.date || fieldErrors.time) scrollSheetToField(createScrollRef, createLocationY.current ? createLocationY.current * 0.35 : 120);
      else if (fieldErrors.location) scrollSheetToField(createScrollRef, createLocationY.current);
      return;
    }
    setCreateFormErrors({});

    setCreating(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        date: form.date.trim(),
        time: form.time.trim(),
        location: form.location.trim(),
        category: form.category,
        maxParticipants: form.maxParticipants ? parseInt(form.maxParticipants, 10) : 50,
        creatorName: userName,
        ...(form.coordinates ? { coordinates: form.coordinates } : {}),
        recurrence: buildEventRecurrence(form.recurrence),
      };

      // Banner goes to event-service → pure AWS S3 (no multer)
      if (bannerAsset?.base64 || bannerAsset?.uri) {
        try {
          const base64 =
            bannerAsset.base64 ||
            (await FileSystem.readAsStringAsync(bannerAsset.uri, {
              encoding: FileSystem.EncodingType.Base64,
            }));
          payload.banner = base64;
          payload.bannerMimeType = bannerAsset.mimeType || "image/jpeg";
        } catch {
          Alert.alert("Banner", "Could not read the banner image. Creating event without it.");
        }
      }

      await createEventAPI(payload);
      setShowCreate(false);
      resetForm();
      await fetchAll();
    } catch (err) {
      const apiFieldErrors = parseCreateFormApiErrors(err);
      if (Object.keys(apiFieldErrors).length > 0) {
        setCreateFormErrors(apiFieldErrors);
      } else {
        const msg = getErrorMessage(err, "Something went wrong. Please check the form and try again.");
        const needsServerUpdate = /recurrence.*not allowed/i.test(msg);
        Alert.alert(
          "Couldn't create event",
          needsServerUpdate
            ? "Repeating events need the latest event-service on your server. Redeploy event-service (same as you did for opponents), then try again."
            : msg,
        );
      }
    } finally {
      setCreating(false);
    }
  };

  const showJoinBlocked = (reason, fromCard) => {
    setJoinBlockedReason(reason);
    if (!fromCard) return;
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

  const handleJoin = async (eventId, evSnapshot) => {
    if (joiningId || leavingId) return;
    const ev =
      evSnapshot ||
      events.find((e) => e._id === eventId) ||
      myEvents.find((e) => e._id === eventId) ||
      joinedEvents.find((e) => e._id === eventId) ||
      nearbyEvents.find((e) => e._id === eventId);

    if (ev && isEventCancelled(ev)) {
      showJoinBlocked("cancelled", true);
      return;
    }
    if (ev && isEventEnded(ev)) {
      showJoinBlocked("ended", true);
      return;
    }
    if (ev && isEventFull(ev)) {
      showJoinBlocked("full", true);
      return;
    }

    setJoinBlockedReason(null);
    setJoiningId(eventId);
    try {
      await joinEventAPI(eventId, userName);
      await clearUpcomingCache();
      await fetchAll();
    } catch (err) {
      const blockReason = parseJoinBlockReason(err);
      if (blockReason) showJoinBlocked(blockReason, true);
      else Alert.alert("Couldn't join", getErrorMessage(err, "Please try again in a moment."));
    } finally {
      setJoiningId(null);
    }
  };

  const handleLeave = (eventId) => {
    if (leavingId || joiningId) return;
    Alert.alert("Leave Event", "Are you sure you want to leave this event?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          setLeavingId(eventId);
          try {
            await leaveEventAPI(eventId);
            await clearUpcomingCache();
            await fetchAll();
            } catch (err) {
            Alert.alert("Error", getErrorMessage(err, "Failed to leave event"));
          } finally {
            setLeavingId(null);
          }
        },
      },
    ]);
  };

  const handleDelete = (eventId) => {
    Alert.alert("Delete Event", "Delete this event permanently?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteEventAPI(eventId);
            await fetchAll();
          } catch (err) {
            Alert.alert("Error", getErrorMessage(err, "Failed to delete event"));
          }
        },
      },
    ]);
  };











  // ── Schedule local reminder notification ──

  // ── Photo upload ──


  // ── Announcements ──


  // ── Recap ──


  const handleScannedJoinInput = async (rawInput, { rescan } = {}) => {
    const shareId = extractEventShareId(rawInput);
    if (!shareId) {
      Alert.alert(
        "Invalid invite",
        "We couldn't find a valid event invite code in that QR or link.\n\nMake sure you're scanning the Share Event QR (not the host's check-in QR).",
        [{ text: "OK", onPress: () => rescan && rescan() }],
      );
      return;
    }
    setJoiningEvent(true);
    try {
      const data = await getEventByShareIdAPI(shareId);
      const event = data?.event || data?.data || data;
      if (!event?._id) throw new Error("Event not found");
      setShowJoinEvent(false);
      setJoinEventUrl("");
      setEventScanned(false);
      router.push(`/events/${event._id}`);
      if (isEventCancelled(event)) {
        Alert.alert("Event cancelled", "This event has been cancelled and is no longer accepting participants.");
      } else if (isEventEnded(event)) {
        Alert.alert("Event ended", "This event has already taken place.");
      }
    } catch (err) {
      const status = err?.response?.status;
      const message =
        status === 404
          ? "We couldn't find this event. It may have been deleted, or the invite code is no longer valid."
          : getErrorMessage(err, "Invalid or expired invite link.");
      Alert.alert("Failed to open event", message, [{ text: "OK", onPress: () => rescan && rescan() }]);
    } finally {
      setJoiningEvent(false);
    }
  };

  const joinEventByShareId = (shareId) => handleScannedJoinInput(shareId);

  const handleEventQRScanned = useCallback(({ data }) => {
    if (eventScanned || joiningEvent) return;
    setEventScanned(true);
    handleScannedJoinInput(data, { rescan: () => setEventScanned(false) });
  }, [eventScanned, joiningEvent]);

  const handleUploadEventQR = async () => {
    if (!(await ensurePhotoLibraryAccess())) return Alert.alert("Permission needed", "Please allow photo access.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", allowsEditing: false, quality: 0.9 });
    if (result.canceled || !result.assets?.length) return;
    setJoiningEvent(true);
    try {
      const base64 = await FileSystem.readAsStringAsync(result.assets[0].uri, { encoding: FileSystem.EncodingType.Base64 });
      const res = await scanReceiptAPI(base64, result.assets[0].mimeType || "image/jpeg", "barcode");
      const barcodeValue = res?.data?.barcode;
      if (!barcodeValue) return Alert.alert("No QR found", "No QR code was detected in that image. Try a clearer photo.");
      await handleScannedJoinInput(barcodeValue);
    } catch {
      Alert.alert("Error", "Could not read QR code from image.");
    } finally { setJoiningEvent(false); }
  };

  const baseEvents =
    tab === "mine" ? myEvents
    : tab === "joined" ? joinedEvents
    : tab === "nearby" ? nearbyEvents
    : events;

  const displayedEvents = sortEventsForDisplay(
    categoryFilter === "all"
      ? baseEvents
      : baseEvents.filter((ev) => ev.category === categoryFilter),
  );
  const eventSections = buildEventSections(displayedEvents).map((s) => ({
    ...s,
    data: chunkPairs(s.data),
  }));
  // Upcoming, joinable picks for the "Suggested Events" carousel at the top.
  // Exclude events the current user hosts — "suggested" is for discovering others'.
  const suggestedEvents = displayedEvents
    .filter(
      (ev) =>
        !isEventEnded(ev) &&
        !isEventCancelled(ev) &&
        !isEventOwner(ev, userId),
    )
    .slice(0, 6);
  const isListLoading =
    loading ||
    (tab === "nearby" &&
      locationStatus === "granted" &&
      nearbyLoading &&
      nearbyEvents.length === 0);

  // ── Luma Home data ──────────────────────────────────────────────
  // Top section is always Joined groups (hosts you've joined)
  const homeGroups = useMemo(
    () => buildGroupsFromEvents(joinedEvents, userProfiles, userId),
    [joinedEvents, userProfiles, userId],
  );

  const homeFilterCounts = useMemo(() => {
    const counts = computeHomeFilterCounts({
      myEvents,
      joinedEvents,
      savedEvents,
      isPastOrInactive: isEventPastOrInactive,
    });
    // Chip matches the Joined groups tiles (unique hosts), not event rows
    return { ...counts, groups: homeGroups.length };
  }, [myEvents, joinedEvents, savedEvents, homeGroups]);

  const homeSourceEvents = useMemo(
    () =>
      selectHomeFilterEvents({
        filter: eventFilter,
        myEvents,
        joinedEvents,
        savedEvents,
        selectedGroupId,
        isPastOrInactive: isEventPastOrInactive,
      }),
    [eventFilter, myEvents, joinedEvents, savedEvents, selectedGroupId],
  );

  const homeEventSections = useMemo(
    () =>
      groupEventsByDay(
        sortEventsForDisplay(homeSourceEvents, { includePast: eventFilter === "past" }),
      ),
    [homeSourceEvents, eventFilter],
  );

  const handleEventFilterChange = useCallback((key) => {
    if (!isHomeFilterKey(key)) return;
    setEventFilter(key);
    // Host / created-event narrowing only on group filters
    if (key !== "groups" && key !== "yours") setSelectedGroupId(null);
  }, []);

  const handleHomeShare = async (ev) => {
    if (!ev) return;
    try {
      if (ev.shareId) {
        await shareEventInvite({
          title: ev.title,
          eventTitle: ev.title,
          shareId: ev.shareId,
        });
      } else {
        openEventDetails(ev._id);
      }
    } catch {
      /* dismissed */
    }
  };

  const handleToggleSave = async (ev) => {
    const id = getEventId(ev);
    if (!id) return;
    const wasSaved = !!savedEventIds[id];
    setSavedEvents((prev) => applySavedToggle(prev, ev, !wasSaved));
    try {
      const res = await toggleEventLikeAPI(id);
      if (typeof res?.liked === "boolean") {
        const confirmed = res.event
          ? { ...res.event, likedByMe: res.liked }
          : { ...ev, likedByMe: res.liked };
        setSavedEvents((prev) => applySavedToggle(prev, confirmed, res.liked));
      }
    } catch {
      setSavedEvents((prev) => applySavedToggle(prev, ev, wasSaved));
      Alert.alert("Error", "Failed to update saved event");
    }
  };

  const handleEventsNav = (key) => {
    setEventsNavTab(key);
    if (key === "explore") {
      setSelectedGroupId(null);
      setTab(userLocation ? "nearby" : "all");
    }
  };
  const explorePane = (
    <EventsExplore
      events={uniqueEventsById([...events, ...nearbyEvents, ...myEvents, ...joinedEvents])}
      userProfiles={userProfiles}
      savedEventIds={savedEventIds}
      searchInput={searchInput}
      onSearchChange={handleSearchChange}
      locationLabel={userLocation?.city || ""}
      loading={isListLoading}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onOpenEvent={(ev) => openEventDetails(typeof ev === "string" ? ev : ev?._id)}
      onShareEvent={handleHomeShare}
      onToggleSave={handleToggleSave}
      currentUserId={userId}
      onEditEvent={(ev) => ev?._id && router.push(`/events/${ev._id}?edit=1`)}
      onDeleteEvent={(ev) => {
        if (ev?._id) handleDelete(ev._id);
      }}
      userLocation={userLocation}
      onSeeMap={() => {
        if (userLocation) setTab("nearby");
      }}
      onSearchMapArea={(region) => {
        if (region?.latitude && region?.longitude) {
          fetchNearbyEvents({
            latitude: region.latitude,
            longitude: region.longitude,
          });
          setTab("nearby");
        }
      }}
      onBrowseGroups={() => {
        setEventFilter("groups");
        setEventsNavTab("home");
      }}
    />
  );

  const eventNotificationItems = mapEventFeedNotifications(eventInbox);

  const notificationsPane = (
    <EventsNotifications
      items={eventNotificationItems}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onOpenEvent={(id) => openEventDetails(id)}
      onItemsUpdated={fetchEventNotifications}
    />
  );

  const messagesPane = (
    <EventsMessages
      conversations={dmConversations}
      refreshing={dmRefreshing}
      loading={dmLoading && dmConversations.length === 0}
      onRefresh={() => fetchDmConversations({ soft: true })}
      onCompose={() => setShowCompose(true)}
      onOpenInbox={openArchivedInbox}
      onOpenConversation={openDmConversation}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
      <StatusBar backgroundColor={LUMA.bg} barStyle="light-content" />

      <EventsHome
        userName={userName}
        profilePicture={backendUser?.profilePicture}
        groups={homeGroups}
        groupsTitle={JOINED_GROUPS_LABEL}
        filter={eventFilter}
        onFilterChange={handleEventFilterChange}
        sections={homeEventSections}
        userProfiles={userProfiles}
        savedEventIds={savedEventIds}
        filterCounts={homeFilterCounts}
        loading={loading}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onOpenProfile={() => router.push("/profile")}
        onOpenEvent={(ev) => openEventDetails(typeof ev === "string" ? ev : ev?._id)}
        onShareEvent={handleHomeShare}
        onToggleSave={handleToggleSave}
        currentUserId={userId}
        onEditEvent={(ev) => ev?._id && router.push(`/events/${ev._id}?edit=1`)}
        onDeleteEvent={(ev) => {
          if (ev?._id) handleDelete(ev._id);
        }}
        onStartGroup={() => setShowCreate(true)}
        onCreateEvent={() => setShowCreate(true)}
        onOpenGroup={(g) => {
          if (g?.eventId) {
            openEventDetails(g.eventId);
            return;
          }
          setSelectedGroupId(g?.id || null);
          setEventFilter("groups");
          setEventsNavTab("home");
        }}
        onMoreGroups={() => {
          setSelectedGroupId(null);
          setTab(userLocation ? "nearby" : "all");
          setEventsNavTab("explore");
        }}
        onDiscoverGroups={() => {
          setSelectedGroupId(null);
          setTab(userLocation ? "nearby" : "all");
          setEventsNavTab("explore");
        }}
        onDiscoverEvents={() => {
          setSelectedGroupId(null);
          setTab(userLocation ? "nearby" : "all");
          setEventsNavTab("explore");
        }}
        activeTab={eventsNavTab}
        onTabChange={handleEventsNav}
        exploreContent={explorePane}
        notificationsContent={notificationsPane}
        messagesContent={messagesPane}
        messagesUnread={messagesUnread}
        onBackHome={leaveEvents}
      />

      <EventsComposeSheet
        visible={showCompose}
        contacts={dmContacts}
        onClose={() => setShowCompose(false)}
        onSelectContact={startDmWithContact}
      />

      <EventsMessagesInbox
        visible={showDmInbox}
        conversations={dmArchived}
        loading={inboxLoading}
        onClose={() => setShowDmInbox(false)}
        onOpenConversation={openDmConversation}
        onUnarchive={unarchiveDm}
      />

      <EventsChatScreen
        visible={!!activeDm}
        conversation={activeDm}
        currentUserId={userId}
        currentUserName={userName}
        onClose={() => setActiveDm(null)}
        onConversationUpdated={upsertDmConversation}
        socket={dmSocket}
      />

      <KeyboardBottomSheet
        visible={showCreate}
        onClose={() => {
          setShowCreate(false);
          resetForm();
        }}
        scrollRef={createScrollRef}
        sheetBackgroundColor={LUMA.bg}
        footerBorderColor="rgba(255,255,255,0.08)"
        maxHeightRatio={0.92}
        footer={(
          <TouchableOpacity
            onPress={handleCreate}
            disabled={creating}
            style={{
              backgroundColor: LUMA.accent,
              borderRadius: 999,
              paddingVertical: 16,
              alignItems: "center",
              opacity: creating ? 0.6 : 1,
            }}
          >
            {creating ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontFamily: fonts.bold, fontSize: 16 }}>
                Create event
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
            Create event
          </Text>
          <TouchableOpacity
            onPress={() => {
              setShowCreate(false);
              resetForm();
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

        {/* Banner / thumbnail */}
        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>BANNER</Text>
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={pickEventBanner}
          style={{
            height: 168,
            borderRadius: 18,
            overflow: "hidden",
            backgroundColor: "#1A1A1D",
            borderWidth: 1.5,
            borderColor: bannerAsset ? LUMA.accent : "#2E2E33",
            borderStyle: bannerAsset ? "solid" : "dashed",
            marginBottom: 18,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {bannerAsset?.uri ? (
            <>
              <Image
                source={{ uri: bannerAsset.uri }}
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
                    setBannerAsset(null);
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
          value={form.title}
          onChangeText={(v) => {
            setForm({ ...form, title: v });
            clearCreateFieldError("title");
          }}
          style={[
            styles.input,
            {
              backgroundColor: "#1A1A1D",
              borderColor: "#2E2E33",
              borderRadius: 14,
              color: "#fff",
              fontFamily: fonts.regular,
            },
            createFormErrors.title && { borderColor: "#F87171", backgroundColor: "rgba(239,68,68,0.12)" },
          ]}
          placeholder="Give your event a name"
          placeholderTextColor="#6B6B72"
        />
        <FieldErrorText message={createFormErrors.title} />

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>DESCRIPTION</Text>
        <TextInput
          value={form.description}
          onChangeText={(v) => setForm({ ...form, description: v })}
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
              onPress={() => setShowDatePicker(true)}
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
                createFormErrors.date && { borderColor: "#F87171", backgroundColor: "rgba(239,68,68,0.12)" },
              ]}
            >
              <Text style={{ color: form.date ? "#fff" : "#6B6B72", fontSize: 15, fontFamily: fonts.regular }}>
                {form.date ? formatEventDateLabel(form.date) : "Select date"}
              </Text>
              <Ionicons name="calendar-outline" size={18} color="#8B8B93" />
            </TouchableOpacity>
            <FieldErrorText message={createFormErrors.date} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>TIME *</Text>
            <TouchableOpacity
              onPress={() => setShowTimePicker(true)}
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
                createFormErrors.time && { borderColor: "#F87171", backgroundColor: "rgba(239,68,68,0.12)" },
              ]}
            >
              <Text style={{ color: timeDisplay ? "#fff" : "#6B6B72", fontSize: 15, fontFamily: fonts.regular }}>
                {timeDisplay || "Select time"}
              </Text>
              <Ionicons name="time-outline" size={18} color="#8B8B93" />
            </TouchableOpacity>
            <FieldErrorText message={createFormErrors.time} />
          </View>
        </View>

        {showDatePicker && (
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
              value={pickerDate}
              mode="date"
              display={Platform.OS === "ios" ? "inline" : "default"}
              minimumDate={new Date()}
              onChange={onDateChange}
              themeVariant={isDark ? "dark" : "light"}
              accentColor={LUMA.accent}
            />
            {Platform.OS === "ios" && (
              <TouchableOpacity
                onPress={() => setShowDatePicker(false)}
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

        {showTimePicker && (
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
              value={pickerDate}
              mode="time"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              is24Hour={false}
              onChange={onTimeChange}
              themeVariant={isDark ? "dark" : "light"}
              accentColor={LUMA.accent}
            />
            {Platform.OS === "ios" && (
              <TouchableOpacity
                onPress={() => setShowTimePicker(false)}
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

        <View
          onLayout={(e) => {
            createLocationY.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>LOCATION *</Text>
          <GooglePlacesInput
            value={form.location}
            onSelect={(v, coords) => {
              setForm((p) => ({ ...p, location: v, coordinates: coords || null }));
              clearCreateFieldError("location");
            }}
            onFocus={() => scrollSheetToField(createScrollRef, createLocationY.current)}
            placeholder="Venue / address"
            textColor="#FFFFFF"
            placeholderTextColor="#6B6B72"
            inputStyle={{
              backgroundColor: createFormErrors.location ? "rgba(239,68,68,0.12)" : "#1A1A1D",
              borderWidth: 1,
              borderColor: createFormErrors.location ? "#F87171" : "#2E2E33",
              borderRadius: 14,
            }}
            containerStyle={{ marginBottom: createFormErrors.location ? 4 : 14 }}
          />
          <FieldErrorText message={createFormErrors.location} />
        </View>

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>CATEGORY</Text>
        <CategoryPicker
          value={form.category}
          onChange={(v) => setForm({ ...form, category: v })}
          theme={T}
        />

        <View
          onLayout={(e) => {
            createMaxParticipantsY.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>
            MAX PARTICIPANTS
          </Text>
          <TextInput
            value={form.maxParticipants}
            onChangeText={(v) => setForm({ ...form, maxParticipants: v })}
            onFocus={() => scrollSheetToField(createScrollRef, createMaxParticipantsY.current)}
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
            placeholder="Default 50"
            placeholderTextColor="#6B6B72"
            keyboardType="number-pad"
          />
        </View>

        <Text style={[styles.label, { color: "#A1A1AA", fontFamily: fonts.bold }]}>REPEAT</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 20 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[
              { v: "none", l: "No Repeat" },
              { v: "daily", l: "Daily" },
              { v: "weekly", l: "Weekly" },
              { v: "monthly", l: "Monthly" },
            ].map((r) => {
              const active = form.recurrence.type === r.v;
              return (
                <TouchableOpacity
                  key={r.v}
                  onPress={() =>
                    setForm((p) => ({ ...p, recurrence: { ...p.recurrence, type: r.v } }))
                  }
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 999,
                    backgroundColor: active ? LUMA.accent : "#1A1A1D",
                    borderWidth: 1,
                    borderColor: active ? LUMA.accent : "#2E2E33",
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#fff" : "#A1A1AA",
                      fontFamily: fonts.semiBold,
                      fontSize: 13,
                    }}
                  >
                    {r.l}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </KeyboardBottomSheet>


    </View>
  );
}
