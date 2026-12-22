import { useState, useEffect, useCallback, useRef } from "react";
import { Image as ExpoImage } from "expo-image";
import { ActivityIndicator, Alert, Dimensions, Image, Keyboard, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, Share, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FlashList } from "@shopify/flash-list";
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import Animated, { FadeInUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as Contacts from "expo-contacts";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import { io } from "socket.io-client";
import QRCode from "react-native-qrcode-svg";
import { getTeamByIdAPI, getTeamsAPI } from "@/services/TeamApi";
import { getUserByIdAPI } from "@/services/AuthApi";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";
import { getPlayersByTeamAPI, createPlayerAPI, updatePlayerAPI, deletePlayerAPI, createTeamJoinLinkAPI } from "@/services/PlayerApi";
import { showToast } from "@/context/ToastContext";
import { useAIRefresh } from "@/lib/aiEvents";
import { createTeamJoinLink } from "@/lib/shareLinks";
import { TEAM_EMPTY_ICONS, TEAM_EMPTY_ICON_STYLE } from "@/constants/teamEmptyIcons";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { roleBadge, PlayerAvatar, Badge, FONT } from "./helpers";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { FOOTBALL_PLAYER_POSITIONS, normalizeFootballPositionCode } from "@/components/game/footballFormations";
import { useBackendAuth } from "@/context/BackendAuthContext";
import {
  decideCourtGameJoinRequest,
  loadCourtGameJoinRequests,
  readCourtBookingPostState,
  updateCourtBookingPostVisibility,
} from "@/lib/courtBookingPostStore";
import { formatRequestAgo } from "@/lib/courtGameJoinRequests";

const MANAGE_TABS = [
  { key: "requests", label: "Requests" },
  { key: "invited", label: "Invited" },
  { key: "playing", label: "Playing" },
  { key: "retired", label: "Retired" },
];

/** Soft badge colors on dark surfaces (light keeps helpers.roleBadge). */
const ROLE_BADGE_DARK = {
  player: { bg: "rgba(34,197,94,0.18)", text: "#86EFAC", label: "Player" },
  manager: { bg: "rgba(59,130,246,0.2)", text: "#93C5FD", label: "Manager" },
  spectator: { bg: "rgba(245,158,11,0.18)", text: "#FBBF24", label: "Spectator" },
};

const scrollToFieldY = (scrollRef, yOffset, delayMs = Platform.OS === "ios" ? 320 : 150) => {
  setTimeout(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, yOffset - 80),
      animated: true,
    });
  }, delayMs);
};

// Mirror Split Bill (tricount) New Group sheet sizing so the keyboard behaviour
// and button placement are identical across both flows.
const { height: ADD_PLAYER_WINDOW_HEIGHT } = Dimensions.get("window");
const ADD_PLAYER_MODAL_MAX_HEIGHT = Math.round(ADD_PLAYER_WINDOW_HEIGHT * 0.92);
const ADD_PLAYER_SHEET_HEADER_HEIGHT = 64;
const ADD_PLAYER_SHEET_FOOTER_HEIGHT = 88;
const getAddPlayerSheetLayout = (keyboardInset, bottomInset = 0, topInset = 0) => {
  const footerHeight = ADD_PLAYER_SHEET_FOOTER_HEIGHT + bottomInset;
  const sheetMaxHeight = Math.max(
    320,
    Math.min(
      ADD_PLAYER_MODAL_MAX_HEIGHT,
      ADD_PLAYER_WINDOW_HEIGHT - topInset - Math.max(keyboardInset, bottomInset) - 16,
    ),
  );
  const scrollMaxHeight = Math.max(
    160,
    sheetMaxHeight - ADD_PLAYER_SHEET_HEADER_HEIGHT - footerHeight - 16,
  );
  return { sheetMaxHeight, scrollMaxHeight };
};

const normalizeTeamId = (value) => {
  if (!value) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object") {
    if (value._id || value.id) return String(value._id || value.id);
    return "";
  }
  return "";
};

const buildPlayerSaveErrors = (error, fallbackMessage = "Failed to save player") => {
  const responseData = error?.response?.data;
  const detailErrors = Array.isArray(responseData?.errors) ? responseData.errors : [];
  const nextErrors = {};

  detailErrors.forEach((detail) => {
    if (!detail?.field || !detail?.message) return;

    const field = detail.field.startsWith("emails.")
      ? "parentEmail"
      : detail.field;

    if (!nextErrors[field]) {
      nextErrors[field] = detail.message;
    }
  });

  const submitMessage =
    detailErrors.find((detail) => detail?.message)?.message ||
    responseData?.message ||
    error?.message ||
    fallbackMessage;

  if (
    !nextErrors.jerseyNumber &&
    ((responseData?.data?.available === false && responseData?.data?.jerseyNumber !== undefined) ||
      (/jersey/i.test(submitMessage) && /(taken|already|duplicate)/i.test(submitMessage)))
  ) {
    nextErrors.jerseyNumber = submitMessage;
  }

  return Object.keys(nextErrors).length > 0
    ? nextErrors
    : { submit: submitMessage };
};

export default function TeamTab({
  team,
  players,
  isOwner,
  isTeamOwner = false,
  teamId,
  onRefresh,
  refreshing = false,
  pullRefresh = null,
  isSelfOwnedOpponent = false,
  opponentTeamId = null,
  initialRoster = "myTeam",
  onConsumeInitialRoster,
}) {
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const { backendUser } = useBackendAuth();
  const myId = String(backendUser?._id || backendUser?.id || backendUser?.userId || "");
  const myDisplayName =
    backendUser?.name || backendUser?.username || backendUser?.email?.split("@")[0] || "Host";
  const myAvatarUri =
    backendUser?.profileImage || backendUser?.profilePicture || backendUser?.avatar || "";
  const teamCreatorId =
    typeof team?.createdBy === "string"
      ? team.createdBy.trim()
      : String(team?.createdBy?._id || team?.createdBy?.id || "").trim();
  const playerCreatorId = String(
    (players || []).find((p) => p?.createdBy)?.createdBy || "",
  ).trim();
  const hostUserId = teamCreatorId || playerCreatorId;
  const isCreatorViewer = hostUserId
    ? Boolean(myId) && hostUserId === myId
    : Boolean(isTeamOwner);
  const [fetchedHost, setFetchedHost] = useState(null);

  useEffect(() => {
    let alive = true;
    if (isCreatorViewer || !hostUserId) return;
    (async () => {
      try {
        const res = await getUserByIdAPI(hostUserId);
        const u = res?.data || res?.user || res;
        if (alive && u && typeof u === "object") {
          setFetchedHost(u);
        }
      } catch {
        // non-fatal
      }
    })();
    return () => {
      alive = false;
    };
  }, [isCreatorViewer, hostUserId]);

  const teamHostName = isCreatorViewer
    ? myDisplayName
    : fetchedHost?.fullname ||
      fetchedHost?.name ||
      fetchedHost?.username ||
      [fetchedHost?.firstName, fetchedHost?.lastName].filter(Boolean).join(" ") ||
      team?.ownerName ||
      team?.createdBy?.name ||
      team?.owner?.name ||
      team?.creatorName ||
      "Host";
  const teamHostAvatar = isCreatorViewer
    ? myAvatarUri
    : fetchedHost?.profilePicture ||
      fetchedHost?.profileImage ||
      fetchedHost?.avatar ||
      team?.ownerAvatar ||
      team?.createdBy?.profileImage ||
      team?.owner?.profileImage ||
      "";
  const attachedBookingId = String(team?.homeCourt?.bookingId || "");
  const [manageTab, setManageTab] = useState("playing");
  const [courtRequests, setCourtRequests] = useState([]);
  const [courtRetired, setCourtRetired] = useState([]);
  const [courtManageLoading, setCourtManageLoading] = useState(false);
  const [decidingReqId, setDecidingReqId] = useState("");
  const [matchFull, setMatchFull] = useState(false);
  const [matchFullBusy, setMatchFullBusy] = useState(false);
  const [matchFullModalOpen, setMatchFullModalOpen] = useState(false);
  const [teamRetired, setTeamRetired] = useState([]);
  const [retireTarget, setRetireTarget] = useState(null);
  const [retireNote, setRetireNote] = useState("");
  const [moveTarget, setMoveTarget] = useState(null);
  const [movingPlayer, setMovingPlayer] = useState(false);
  const [myOwnedTeams, setMyOwnedTeams] = useState([]);

  useEffect(() => {
    if (!isOwner && !isTeamOwner) return;
    let alive = true;
    getTeamsAPI()
      .then((res) => {
        if (!alive) return;
        const list = res?.data || res?.teams || [];
        setMyOwnedTeams(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isOwner, isTeamOwner, teamId]);

  const [retireBusy, setRetireBusy] = useState(false);

  const [retiredReloadKey, setRetiredReloadKey] = useState(0);
  useAIRefresh(["roster", "teams"], () => setRetiredReloadKey((k) => k + 1));

  useEffect(() => {
    let alive = true;
    if (!teamId) return;
    AsyncStorage.getItem(`team_retired_v1:${teamId}`)
      .then((raw) => {
        if (!alive) return;
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) setTeamRetired(parsed);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [teamId, retiredReloadKey]);

  const handleConfirmRetire = useCallback(async () => {
    if (!retireTarget || retireBusy) return;
    setRetireBusy(true);
    try {
      const pid = String(retireTarget._id || retireTarget.id || "");
      const fullName =
        [retireTarget.firstName, retireTarget.lastName].filter(Boolean).join(" ").trim() ||
        retireTarget.name ||
        "Player";
      const entry = {
        id: pid,
        name: fullName,
        note: retireNote.trim(),
        retiredAt: new Date().toISOString(),
        retiredBy: myDisplayName,
      };
      const nextList = [entry, ...teamRetired.filter((r) => String(r.id) !== pid)];
      setTeamRetired(nextList);
      if (teamId) {
        await AsyncStorage.setItem(`team_retired_v1:${teamId}`, JSON.stringify(nextList));
      }
      setRetireTarget(null);
      setRetireNote("");
      showToast(`${fullName} moved to Retired`, "success");
    } catch (err) {
      Alert.alert("Could not retire player", err?.message || "Please try again.");
    } finally {
      setRetireBusy(false);
    }
  }, [retireTarget, retireBusy, retireNote, myDisplayName, teamRetired, teamId]);

  const handleAddBackRetiredTeamMember = useCallback(
    async (entry) => {
      const pid = String(entry?.id || "");
      const nextList = teamRetired.filter((r) => String(r.id) !== pid);
      setTeamRetired(nextList);
      if (teamId) {
        await AsyncStorage.setItem(`team_retired_v1:${teamId}`, JSON.stringify(nextList)).catch(() => {});
      }
      showToast(`${entry?.name || "Player"} added back to Playing`, "success");
    },
    [teamRetired, teamId],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      if (attachedBookingId) {
        const state = await readCourtBookingPostState(attachedBookingId).catch(() => null);
        if (alive && state) {
          setMatchFull(!!state.matchFull);
          return;
        }
      }
      if (!teamId) return;
      const saved = await AsyncStorage.getItem(`team_match_full_v1:${teamId}`).catch(() => null);
      if (alive && saved != null) setMatchFull(saved === "1");
    })();
    return () => {
      alive = false;
    };
  }, [attachedBookingId, teamId]);

  const applyMatchFull = useCallback(
    async (next) => {
      if (matchFullBusy) return;
      setMatchFullBusy(true);
      try {
        if (attachedBookingId) {
          await updateCourtBookingPostVisibility(attachedBookingId, { matchFull: next });
        }
        if (teamId) {
          await AsyncStorage.setItem(`team_match_full_v1:${teamId}`, next ? "1" : "0");
        }
        setMatchFull(next);
        showToast(next ? "Marked as Match Full" : "Match reopened for players", "success");
      } catch (err) {
        Alert.alert("Could not update match", err?.message || "Please try again.");
      } finally {
        setMatchFullBusy(false);
      }
    },
    [matchFullBusy, attachedBookingId, teamId],
  );

  const handleToggleMatchFull = useCallback(
    (next) => {
      if (next) {
        setMatchFullModalOpen(true);
      } else {
        applyMatchFull(false);
      }
    },
    [applyMatchFull],
  );

  const handleConfirmMatchFull = useCallback(async () => {
    await applyMatchFull(true);
    setMatchFullModalOpen(false);
  }, [applyMatchFull]);

  const loadCourtManage = useCallback(async () => {
    if (!attachedBookingId) {
      setCourtRequests([]);
      setCourtRetired([]);
      return;
    }
    setCourtManageLoading(true);
    try {
      const { pending, retired } = await loadCourtGameJoinRequests(attachedBookingId, myId);
      setCourtRequests(pending || []);
      setCourtRetired(retired || []);
    } catch {
      /* keep last loaded lists */
    } finally {
      setCourtManageLoading(false);
    }
  }, [attachedBookingId, myId]);

  useEffect(() => {
    loadCourtManage();
  }, [loadCourtManage]);

  const handleDecideCourtRequest = useCallback(
    async (req, accept) => {
      if (decidingReqId || !attachedBookingId) return;
      setDecidingReqId(req.id);
      try {
        await decideCourtGameJoinRequest(attachedBookingId, req, accept, {
          hostName: myDisplayName,
          hostAvatar: myAvatarUri,
        });
        setCourtRequests((prev) => prev.filter((r) => r.id !== req.id));
        showToast(accept ? `${req.name} accepted` : `${req.name} declined`, "success");
      } catch (err) {
        Alert.alert(
          accept ? "Could not accept" : "Could not decline",
          err?.message || "Please try again.",
        );
      } finally {
        setDecidingReqId("");
      }
    },
    [decidingReqId, attachedBookingId, myDisplayName, myAvatarUri],
  );

  const [showAddModal, setShowAddModal] = useState(false);
  const [addMode, setAddMode] = useState("manual");
  const [contactsPerm, setContactsPerm] = useState("idle");
  const [contactsList, setContactsList] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [selectedContactIds, setSelectedContactIds] = useState(() => new Set());
  const [invitingContacts, setInvitingContacts] = useState(false);

  const loadPhoneContacts = useCallback(async () => {
    if (Platform.OS === "web") {
      setContactsPerm("denied");
      return;
    }
    setContactsLoading(true);
    try {
      let perm = await Contacts.getPermissionsAsync();
      if (perm.status !== "granted") perm = await Contacts.requestPermissionsAsync();
      setContactsPerm(perm.status === "granted" ? "granted" : "denied");
      if (perm.status !== "granted") return;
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
      const mapped = (data || [])
        .map((c, idx) => {
          const name = String(c.name || [c.firstName, c.lastName].filter(Boolean).join(" ")).trim();
          const phone = String(c.phoneNumbers?.[0]?.number || "").trim();
          const email = String(c.emails?.[0]?.email || "").trim();
          const avatar = c.imageAvailable && c.image?.uri ? c.image.uri : "";
          return {
            id: String(c.id || `c-${idx}`),
            name,
            firstName: String(c.firstName || name.split(" ")[0] || "").trim(),
            lastName: String(c.lastName || name.split(" ").slice(1).join(" ") || "").trim(),
            phone,
            email,
            avatar,
          };
        })
        .filter((c) => c.name && (c.phone || c.email));
      setContactsList(mapped);
    } catch {
      Alert.alert("Contacts", "Could not load your contacts. Please try again.");
    } finally {
      setContactsLoading(false);
    }
  }, []);

  const toggleContactSelect = useCallback((id) => {
    setSelectedContactIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSendContactInvites = useCallback(async () => {
    const chosen = contactsList.filter((c) => selectedContactIds.has(c.id));
    if (!chosen.length || invitingContacts) return;
    setInvitingContacts(true);
    try {
      const targetTeamId = activeTeamId;
      const targetName = isShowingOpponent
        ? opponentTeamData?.teamName || "our team"
        : team?.teamName || "our team";

      let emailSent = 0;
      const phoneOnly = [];
      for (const c of chosen) {
        if (c.email) {
          try {
            await createPlayerAPI({
              teamId: targetTeamId,
              firstName: c.firstName || c.name,
              lastName: c.lastName || "-",
              parentEmail: c.email,
              role: "player",
            });
            emailSent += 1;
          } catch {
            if (c.phone) phoneOnly.push(c);
          }
        } else if (c.phone) {
          phoneOnly.push(c);
        }
      }

      if (emailSent > 0 && onRefresh) onRefresh();

      if (phoneOnly.length > 0) {
        let joinUrl = "";
        try {
          const res = await createTeamJoinLinkAPI(targetTeamId);
          const code = res?.data?.code || res?.code || "";
          joinUrl = res?.data?.url || (code ? createTeamJoinLink(code) : "");
        } catch {
          joinUrl = "";
        }
        const msg = joinUrl
          ? `You're invited to join ${targetName} on PlayFlash! Tap here to join: ${joinUrl}`
          : `You're invited to join ${targetName} on PlayFlash!`;

        if (phoneOnly.length === 1) {
          const digits = phoneOnly[0].phone.replace(/[^\d+]/g, "");
          const sep = Platform.OS === "ios" ? "&" : "?";
          const smsUrl = `sms:${digits}${sep}body=${encodeURIComponent(msg)}`;
          const canOpen = await Linking.canOpenURL(smsUrl).catch(() => false);
          if (canOpen) await Linking.openURL(smsUrl);
          else await Share.share({ message: msg });
        } else {
          await Share.share({ message: msg });
        }
      }

      setSelectedContactIds(new Set());
      setContactSearch("");
      setAddMode("manual");
      setShowAddModal(false);
      if (emailSent > 0) {
        showToast(
          emailSent === 1 ? "Invitation sent!" : `${emailSent} invitations sent!`,
          "success",
        );
      }
    } catch (err) {
      Alert.alert("Invite failed", err?.message || "Could not send invitation.");
    } finally {
      setInvitingContacts(false);
    }
  }, [
    contactsList,
    selectedContactIds,
    invitingContacts,
    activeTeamId,
    isShowingOpponent,
    opponentTeamData?.teamName,
    team?.teamName,
    onRefresh,
  ]);
  const [showJoinShareModal, setShowJoinShareModal] = useState(false);
  const [joinShareLoading, setJoinShareLoading] = useState(false);
  const [joinShareTeamId, setJoinShareTeamId] = useState(null);
  const [joinShareDataByTeam, setJoinShareDataByTeam] = useState({});
  const playerModalScrollRef = useRef(null);
  const emailFieldY = useRef(0);
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const joinShareSheetRef = useRef(null);
  const knownMemberIdsRef = useRef(new Set());
  const initialMembersLoadedRef = useRef(false);
  const addPlayerKeyboardInset = showAddModal ? keyboardInset : 0;
  const playerFooterBottomPad = addPlayerKeyboardInset > 0 ? 8 : Math.max(16, insets.bottom + 16);
  const {
    sheetMaxHeight: addPlayerSheetMaxHeight,
    scrollMaxHeight: addPlayerScrollMaxHeight,
  } = getAddPlayerSheetLayout(addPlayerKeyboardInset, insets.bottom, insets.top);

  const renderSheetBackdrop = useCallback(
    (props) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        opacity={0.55}
        pressBehavior="close"
      />
    ),
    [],
  );

  const openModal = () => {
    Keyboard.dismiss();
    setShowAddModal(true);
  };
  const closeModal = () => {
    Keyboard.dismiss();
    setShowAddModal(false);
    setModalSelectedTeamId(null);
  };

  const [editingPlayer, setEditingPlayer] = useState(null);
  const isChessTeam = team?.sport === "Chess";
  const isFootballTeam = String(team?.sport || "").toLowerCase() === "football";

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    position: "",
    jerseyNumber: "",
    chessRating: "",
    preferredColor: "any",
    role: "player",
    parentEmail: "",
    playerImage: null,
  });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deletingPlayerId, setDeletingPlayerId] = useState(null);
  const [addingDummies, setAddingDummies] = useState(false);

  const clearFieldError = useCallback((field) => {
    setFormErrors((prev) => ({
      ...prev,
      [field]: undefined,
      submit: undefined,
    }));
  }, []);

  const _launchPicker = async (launchFn) => {
    try {
      const result = await launchFn();
      if (!result.canceled && result.assets?.length > 0) {
        setForm((prev) => ({ ...prev, playerImage: result.assets[0] }));
      }
    } catch (err) {
      Alert.alert("Image Picker Error", String(err?.message || err));
    }
  };

  const pickPlayerImage = async () => {
    const allowed = await ensurePhotoLibraryAccess();
    if (!allowed) {
      Alert.alert("Permission needed", "Please allow access to your photos.");
      return;
    }
    await _launchPicker(() =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images",
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      })
    );
  };

  const takePlayerPhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission needed", "Please allow camera access.");
      return;
    }
    await _launchPicker(() =>
      ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      })
    );
  };

  // Dual-team roster state (matching frontend TeamPage.jsx)
  const [activeRoster, setActiveRoster] = useState(initialRoster === "opponent" ? "opponent" : "myTeam"); // "myTeam" | "opponent"

  useEffect(() => {
    if (initialRoster === "opponent") {
      setActiveRoster("opponent");
      onConsumeInitialRoster?.();
    }
  }, [initialRoster, onConsumeInitialRoster]);
  const [opponentTeamData, setOpponentTeamData] = useState(null);
  const [opponentPlayers, setOpponentPlayers] = useState([]);
  const [loadingOpponentPlayers, setLoadingOpponentPlayers] = useState(false);
  const [modalSelectedTeamId, setModalSelectedTeamId] = useState(null);
  const opponentFetchedRef = useRef(false);
  // Optimistic own-team additions (shown instantly, cleared when parent re-syncs)
  const [pendingOwnPlayers, setPendingOwnPlayers] = useState([]);
  const prevPlayersRef = useRef(players);
  useEffect(() => {
    if (prevPlayersRef.current === players) return;
    prevPlayersRef.current = players;
    // players prop changed because of a real pull-to-refresh or navigation —
    // the fresh list is now authoritative, clear any optimistic entries.
    setPendingOwnPlayers([]);
  }, [players]);

  // Fetch opponent team data when opponent is present
  const fetchOpponentData = useCallback(async (force = false) => {
    if (!opponentTeamId) return;
    if (opponentFetchedRef.current && !force) return;
    opponentFetchedRef.current = true;
    setLoadingOpponentPlayers(true);
    try {
      const teamResp = await getTeamByIdAPI(opponentTeamId);
      if (teamResp?.data || teamResp?.team) {
        setOpponentTeamData(teamResp.data || teamResp.team || teamResp);
      }
      const playerResp = await getPlayersByTeamAPI(opponentTeamId);
      const pls = playerResp?.data || playerResp?.players || [];
      setOpponentPlayers(Array.isArray(pls) ? pls : []);
    } catch (err) {
      opponentFetchedRef.current = false;
      if (err?.response?.status !== 429) {
        console.warn("Failed to fetch opponent team data:", err?.message);
      }
    } finally {
      setLoadingOpponentPlayers(false);
    }
  }, [opponentTeamId]);

  useEffect(() => {
    if (opponentTeamId) {
      fetchOpponentData();
    }
  }, [opponentTeamId, fetchOpponentData]);

  // Determine which roster to show
  const isShowingOpponent = !!opponentTeamId && activeRoster === "opponent";
  const activeTeamId = isShowingOpponent ? opponentTeamId : teamId;
  const activeTeamData = isShowingOpponent ? opponentTeamData || team : team;

  const canMoveBetweenOwnTeams = Boolean(isSelfOwnedOpponent && opponentTeamId && teamId);
  const isMovingFromOpponent = moveTarget
    ? String(moveTarget.teamId || activeTeamId || "") === String(opponentTeamId)
    : isShowingOpponent;
  const opponentDisplayName =
    opponentTeamData?.teamName ||
    myOwnedTeams.find((t) => String(t?._id || t?.id || "") === String(opponentTeamId))?.teamName ||
    team?.opponents?.[0]?.opponentTeamId?.teamName ||
    "Opponent Team";
  const moveDestTeam = canMoveBetweenOwnTeams
    ? isMovingFromOpponent
      ? { id: String(teamId), teamName: team?.teamName || "Your Team" }
      : { id: String(opponentTeamId), teamName: opponentDisplayName }
    : null;

  const handleMovePlayerToTeam = async (destTeam) => {
    if (!moveTarget || !destTeam || movingPlayer) return;
    const destId = String(destTeam._id || destTeam.id || "");
    const playerId = String(moveTarget._id || moveTarget.id || "");
    if (!destId || !playerId || !activeTeamId) return;

    setMovingPlayer(true);
    try {
      const res = await updatePlayerAPI(playerId, { teamId: destId });
      const updatedPlayer = res?.data || { ...moveTarget, teamId: destId };
      const fullName = [moveTarget.firstName, moveTarget.lastName].filter(Boolean).join(" ") || "Player";

      // Immediately update local opponent roster state so both rosters reflect the move right away
      if (String(destId) === String(opponentTeamId)) {
        setOpponentPlayers((prev) => {
          const exists = prev.some((x) => String(x._id || x.id) === playerId);
          return exists
            ? prev.map((x) => (String(x._id || x.id) === playerId ? updatedPlayer : x))
            : [updatedPlayer, ...prev];
        });
      } else {
        setOpponentPlayers((prev) => prev.filter((x) => String(x._id || x.id) !== playerId));
      }

      setMoveTarget(null);
      showToast(`Moved ${fullName} to ${destTeam.teamName || "team"}`, "success");
      onRefresh?.();
    } catch (err) {
      Alert.alert("Could not move player", err?.response?.data?.message || err?.message || "Please try again.");
    } finally {
      setMovingPlayer(false);
    }
  };
  const ownTeamKey = normalizeTeamId(teamId);
  const opponentTeamKey = normalizeTeamId(opponentTeamId);
  const resolveTeamMeta = useCallback(
    (candidateTeamId) => {
      const candidateTeamKey = normalizeTeamId(candidateTeamId);
      if (candidateTeamKey && candidateTeamKey === opponentTeamKey) {
        return opponentTeamData || null;
      }

      return team || null;
    },
    [opponentTeamData, opponentTeamKey, team],
  );
  const canManageOpponentTeam = isOwner && isSelfOwnedOpponent && !!opponentTeamKey;
  const canManageActiveTeam = isOwner && (!isShowingOpponent || canManageOpponentTeam);
  const canCreateJoinLinkForTeam = useCallback(
    (candidateTeamId) => {
      if (!isTeamOwner) return false;
      const candidateTeamKey = normalizeTeamId(candidateTeamId);
      if (!candidateTeamKey || candidateTeamKey === ownTeamKey) return true;
      return isSelfOwnedOpponent && candidateTeamKey === opponentTeamKey;
    },
    [isTeamOwner, ownTeamKey, isSelfOwnedOpponent, opponentTeamKey],
  );
  const canCreateJoinLinkForActiveTeam = canCreateJoinLinkForTeam(activeTeamId);
  const allMembers = isShowingOpponent
    ? opponentPlayers
    : [...(players || []), ...pendingOwnPlayers];
  const isMemberPendingInvite = (p) => {
    const emailVal = String(
      p?.parentEmail || p?.email || (Array.isArray(p?.emails) ? p.emails[0] : "") || "",
    ).trim();
    const phoneVal = String(p?.phone || p?.mobile || p?.contactNumber || "").trim();
    const hasContact = Boolean(emailVal || phoneVal);
    if (!hasContact) return false;
    const status = String(p?.invitationStatus || p?.status || "").toLowerCase();
    if (
      status === "accepted" ||
      p?.isAccepted === true ||
      Boolean(p?.invitationAcceptedAt) ||
      Boolean(p?.acceptedAt)
    ) {
      return false;
    }
    return status === "pending";
  };
  const retiredTeamMemberIds = new Set(teamRetired.map((r) => String(r.id)));
  const invitedMembers = (allMembers || []).filter(isMemberPendingInvite);
  const playingMembers = (allMembers || []).filter(
    (p) => !isMemberPendingInvite(p) && !retiredTeamMemberIds.has(String(p._id || p.id || "")),
  );
  const handlePullRefresh = pullRefresh || onRefresh;

  useEffect(() => {
    if (!initialMembersLoadedRef.current && allMembers.length > 0) {
      allMembers.forEach((p) => {
        const id = String(p._id || p.id || "");
        if (id) knownMemberIdsRef.current.add(id);
      });
      initialMembersLoadedRef.current = true;
    }
  }, [allMembers]);

  const canManageTeam = useCallback(
    (candidateTeamId) => {
      if (!isOwner) return false;
      const candidateTeamKey = normalizeTeamId(candidateTeamId);
      if (!candidateTeamKey || candidateTeamKey === ownTeamKey) return true;
      return canManageOpponentTeam && candidateTeamKey === opponentTeamKey;
    },
    [isOwner, ownTeamKey, canManageOpponentTeam, opponentTeamKey],
  );

  const canManagePlayer = useCallback(
    (player) => {
      const playerTeamKey = normalizeTeamId(player?.teamId);
      if (playerTeamKey) return canManageTeam(playerTeamKey);
      return canManageActiveTeam;
    },
    [canManageActiveTeam, canManageTeam],
  );

  // Team options for the Add Player modal team selector
  const teamOptionsForModal =
    isSelfOwnedOpponent && opponentTeamId
      ? [
          { id: teamId, name: team?.teamName || "My Team", isCurrent: true },
          {
            id: opponentTeamId,
            name: opponentTeamData?.teamName || "Opponent Team",
            isCurrent: false,
          },
        ]
      : null;

  const inviteTeamOptions =
    isSelfOwnedOpponent && opponentTeamId
      ? [
          { id: teamId, name: team?.teamName || "My Team", accent: "#9AEA62" },
          {
            id: opponentTeamId,
            name: opponentTeamData?.teamName || "Opponent Team",
            accent: "#60A5FA",
          },
        ]
      : [{ id: teamId, name: team?.teamName || "My Team", accent: "#9AEA62" }];

  const openAdd = () => {
    if (!canManageActiveTeam) {
      Alert.alert("Access denied", "You can only add players to teams you manage.");
      return;
    }

    setEditingPlayer(null);
    setForm({
      firstName: "",
      lastName: "",
      position: "",
      jerseyNumber: "",
      chessRating: "",
      preferredColor: "any",
      role: "player",
      parentEmail: "",
      playerImage: null,
    });
    setFormErrors({});
    setModalSelectedTeamId(activeTeamId);
    openModal();
  };

  const fetchJoinShareData = async (selectedTeamId) => {
    if (!selectedTeamId) return;
    if (!canCreateJoinLinkForTeam(selectedTeamId)) {
      Alert.alert("Access denied", "Only the team owner can create a join link.");
      setShowJoinShareModal(false);
      return;
    }
    if (joinShareDataByTeam[selectedTeamId]?.token) return;

    setJoinShareLoading(true);
    try {
      const result = await createTeamJoinLinkAPI(selectedTeamId);
      const data = result?.data || result;
      setJoinShareDataByTeam((prev) => ({ ...prev, [selectedTeamId]: data }));
    } catch (err) {
      Alert.alert("Unable to create link", err?.response?.data?.message || "Please try again.");
      setShowJoinShareModal(false);
    } finally {
      setJoinShareLoading(false);
    }
  };

  const openJoinShare = async () => {
    const initialTeamId =
      isSelfOwnedOpponent && opponentTeamId ? activeTeamId : teamId;
    if (!initialTeamId) return;
    if (!canCreateJoinLinkForTeam(initialTeamId)) {
      Alert.alert("Access denied", "Only the team owner can create a join link.");
      return;
    }

    setJoinShareTeamId(initialTeamId);
    setShowJoinShareModal(true);
    joinShareSheetRef.current?.expand();
    await fetchJoinShareData(initialTeamId);
  };

  const closeJoinShare = useCallback(() => {
    joinShareSheetRef.current?.close();
  }, []);

  const selectedInviteTeam =
    inviteTeamOptions.find((option) => option.id === joinShareTeamId) ||
    inviteTeamOptions[0] ||
    null;
  const joinShareData = joinShareTeamId ? joinShareDataByTeam[joinShareTeamId] : null;
  const joinShareUrl = createTeamJoinLink(joinShareData?.token);

  const handleShareJoinLink = async () => {
    if (!joinShareUrl) return;
    try {
      await Share.share({
        title: `Join ${selectedInviteTeam?.name || team?.teamName || "my team"}`,
        message: `Join ${selectedInviteTeam?.name || team?.teamName || "my team"} on PlayFlash:\n${joinShareUrl}`,
      });
    } catch {}
  };

  const openEdit = (p) => {
    if (!canManagePlayer(p)) {
      Alert.alert("Access denied", "You can only edit players on teams you manage.");
      return;
    }

    setEditingPlayer(p);
    setForm({
      firstName: p.firstName || "",
      lastName: p.lastName || "",
      position: isFootballTeam
        ? normalizeFootballPositionCode(p.position || "")
        : (p.position || ""),
      jerseyNumber: p.jerseyNumber?.toString() || "",
      chessRating: p.chessRating?.toString() || "",
      preferredColor: p.preferredColor || "any",
      role: p.role || "player",
      parentEmail: p.parentEmail || "",
      playerImage: null,
    });
    setFormErrors({});
    setModalSelectedTeamId(normalizeTeamId(p?.teamId) || normalizeTeamId(activeTeamId));
    openModal();
  };

  const handleSave = async () => {
    const errors = {};
    if (!form.firstName.trim()) errors.firstName = "First name is required";
    if (form.role === "player" && form.jerseyNumber && (isNaN(Number(form.jerseyNumber)) || Number(form.jerseyNumber) > 99 || Number(form.jerseyNumber) < 0)) {
      errors.jerseyNumber = "Enter a number between 0 and 99";
    }
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    const targetTeamId = normalizeTeamId(
      editingPlayer
        ? modalSelectedTeamId || activeTeamId
        : isSelfOwnedOpponent && modalSelectedTeamId
          ? modalSelectedTeamId
          : activeTeamId,
    );

    if (editingPlayer && !canManagePlayer(editingPlayer)) {
      setFormErrors({ submit: "You can only edit players on teams you manage." });
      return;
    }

    if (!editingPlayer && !canManageTeam(targetTeamId)) {
      setFormErrors({ submit: "You can only add players to teams you manage." });
      return;
    }

    setFormErrors({});
    setSaving(true);
    try {
      const targetTeamMeta = resolveTeamMeta(targetTeamId);
      let payload;
      if (form.playerImage) {
        const fd = new FormData();
        fd.append("firstName", form.firstName.trim());
        if (form.lastName.trim()) fd.append("lastName", form.lastName.trim());
        if (form.role === "player") {
          if (isChessTeam) {
            if (form.chessRating) fd.append("chessRating", form.chessRating);
            if (form.preferredColor && form.preferredColor !== "any") fd.append("preferredColor", form.preferredColor);
          } else {
            if (form.position.trim()) fd.append("position", form.position.trim());
            if (form.jerseyNumber) fd.append("jerseyNumber", form.jerseyNumber);
          }
        }
        fd.append("role", form.role);
        if (form.parentEmail.trim()) fd.append("parentEmail", form.parentEmail.trim());
        if (!editingPlayer) {
          fd.append("teamId", targetTeamId);
          if (targetTeamMeta?.teamName) fd.append("teamName", targetTeamMeta.teamName);
          if (targetTeamMeta?.sport) fd.append("sport", targetTeamMeta.sport);
          if (targetTeamMeta?.season) fd.append("season", targetTeamMeta.season);
        }
        fd.append("playerimage", {
          uri: form.playerImage.uri,
          type: form.playerImage.mimeType || "image/jpeg",
          name: `player_${Date.now()}.jpg`,
        });
        payload = fd;
      } else {
        payload = {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim() || undefined,
          ...(form.role === "player" && isChessTeam
            ? {
                chessRating: form.chessRating ? parseInt(form.chessRating) : undefined,
                preferredColor: form.preferredColor !== "any" ? form.preferredColor : undefined,
              }
            : {
                position: form.role === "player" ? (form.position.trim() || undefined) : undefined,
                jerseyNumber: form.role === "player" && form.jerseyNumber ? parseInt(form.jerseyNumber) : undefined,
              }),
          role: form.role,
          parentEmail: form.parentEmail.trim() || undefined,
          ...(!editingPlayer && {
            teamId: targetTeamId,
            teamName: targetTeamMeta?.teamName || undefined,
            sport: targetTeamMeta?.sport || undefined,
            season: targetTeamMeta?.season || undefined,
          }),
        };
      }

      if (editingPlayer) {
        const playerId = editingPlayer._id || editingPlayer.id;
        await updatePlayerAPI(playerId, payload);
        closeModal();
        setModalSelectedTeamId(null);

        // Optimistically update the player in the correct local list
        const updatedPlayer = { ...editingPlayer, ...payload, ...(form.playerImage ? { playerimage: form.playerImage.uri } : {}) };
        if (targetTeamId === opponentTeamKey) {
          setOpponentPlayers((prev) =>
            prev.map((x) => (x._id || x.id) === playerId ? updatedPlayer : x)
          );
        } else {
          setPendingOwnPlayers((prev) =>
            prev.map((x) => (x._id || x.id) === playerId ? updatedPlayer : x)
          );
        }
      } else {
        const createdResponse = await createPlayerAPI(payload);
        const createdPlayer = createdResponse?.data || null;
        closeModal();
        setModalSelectedTeamId(null);

        // Use the persisted player returned by the API so follow-up actions
        // like delete use a real database id before the next refresh.
        const nextPlayer = createdPlayer || null;

        if (nextPlayer) {
          if (opponentTeamId && targetTeamId === opponentTeamId) {
            setOpponentPlayers((prev) => [...prev, nextPlayer]);
          } else {
            setPendingOwnPlayers((prev) => [...prev, nextPlayer]);
            // Don't call onRefresh() here — fetchAll loads local disk cache first,
            // which overwrites players with the stale list and wipes the optimistic
            // entry before the fresh API response arrives.
            // The persisted player stays visible; the real sync happens on next
            // pull-to-refresh or tab navigation.
          }
        } else {
          onRefresh?.();
        }
      }
    } catch (err) {
      const nextErrors = buildPlayerSaveErrors(err);
      setFormErrors(nextErrors);
      if (nextErrors.submit) {
        showToast(nextErrors.submit, "error", "top");
      }
    } finally {
      setSaving(false);
    }
  };

  // ── Testing helper: quickly seed a full XI of dummy players ──
  const DUMMY_PLAYER_NAMES = [
    ["Aarav", "Sharma"],
    ["Rohit", "Verma"],
    ["Virat", "Singh"],
    ["Kane", "Williams"],
    ["Steve", "Smith"],
    ["Jos", "Butler"],
    ["Ben", "Stokes"],
    ["Pat", "Cummins"],
    ["Rashid", "Khan"],
    ["Trent", "Boult"],
    ["Jasprit", "Bumrah"],
  ];

  const handleAddDummyPlayers = async () => {
    if (addingDummies) return;
    const targetTeamId = normalizeTeamId(activeTeamId);
    if (!canManageTeam(targetTeamId)) {
      Alert.alert("Access denied", "You can only add players to teams you manage.");
      return;
    }

    setAddingDummies(true);
    try {
      const targetTeamMeta = resolveTeamMeta(targetTeamId);
      // Avoid jersey-number collisions with existing roster members.
      const usedJerseys = new Set(
        (allMembers || [])
          .map((member) => Number(member?.jerseyNumber))
          .filter((num) => Number.isFinite(num)),
      );
      let nextJersey = 1;
      const created = [];

      for (const [firstName, lastName] of DUMMY_PLAYER_NAMES) {
        while (usedJerseys.has(nextJersey) && nextJersey <= 99) nextJersey += 1;
        const jerseyNumber = nextJersey <= 99 ? nextJersey : undefined;
        if (jerseyNumber != null) {
          usedJerseys.add(jerseyNumber);
          nextJersey += 1;
        }

        const payload = {
          firstName,
          lastName,
          role: "player",
          ...(isChessTeam
            ? { chessRating: 1200 }
            : jerseyNumber != null
              ? { jerseyNumber }
              : {}),
          teamId: targetTeamId,
          teamName: targetTeamMeta?.teamName || undefined,
          sport: targetTeamMeta?.sport || undefined,
          season: targetTeamMeta?.season || undefined,
        };

        try {
          const response = await createPlayerAPI(payload);
          const player = response?.data;
          if (player) created.push(player);
        } catch {
          // Skip individual failures (e.g. jersey clash) and keep going.
        }
      }

      if (created.length > 0) {
        if (opponentTeamId && targetTeamId === opponentTeamKey) {
          setOpponentPlayers((prev) => [...prev, ...created]);
        } else {
          setPendingOwnPlayers((prev) => [...prev, ...created]);
        }
        showToast(`Added ${created.length} test players`, "success", "top");
        if (onRefresh) onRefresh(true);
      } else {
        showToast("Could not add test players", "error", "top");
      }
    } finally {
      setAddingDummies(false);
    }
  };

  const handleDeletePlayer = (p) => {
    if (!canManagePlayer(p)) {
      Alert.alert("Access denied", "You can only remove players from teams you manage.");
      return;
    }

    Alert.alert(
      "Remove Player",
      `Remove ${[p.firstName, p.lastName].filter(Boolean).join(' ') || 'this player'} from the team?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            const playerId = p._id || p.id;
            try {
              setDeletingPlayerId(playerId);
              const targetTeamId = normalizeTeamId(p?.teamId) || normalizeTeamId(activeTeamId);
              await deletePlayerAPI(playerId);
              // Optimistic remove from local lists
              if (targetTeamId === opponentTeamKey) {
                setOpponentPlayers((prev) => prev.filter((x) => (x._id || x.id) !== playerId));
              } else {
                setPendingOwnPlayers((prev) => prev.filter((x) => (x._id || x.id) !== playerId));
                onRefresh();
              }
            } catch (err) {
              Alert.alert("Error", err?.response?.data?.message || "Failed to remove player");
            } finally {
              setDeletingPlayerId((current) => (current === playerId ? null : current));
            }
          },
        },
      ]
    );
  };

  const renderPlayer = ({ item: p }) => {
    const badgeBase = roleBadge[p.role] || roleBadge.player;
    const badge = isDark
      ? (ROLE_BADGE_DARK[p.role] || ROLE_BADGE_DARK.player)
      : badgeBase;
    const isManager = p.role === "manager";
    const canManageThisPlayer = canManagePlayer(p);
    const playerId = p._id || p.id;
    const isDeletingPlayer = deletingPlayerId === playerId;
    const pid = String(playerId || "");
    const isNew = initialMembersLoadedRef.current && !knownMemberIdsRef.current.has(pid);
    if (isNew) knownMemberIdsRef.current.add(pid);
    const RowWrapper = isNew ? Animated.View : View;
    const enterAnim = isNew ? FadeInUp.duration(220).springify().damping(18) : undefined;
    return (
      <RowWrapper
        entering={enterAnim}
        className={`rounded-xl p-4 mb-3 mx-4 shadow-sm flex-row items-center ${isDark ? "" : "bg-white"}`}
        style={{
          ...(isDark
            ? {
                backgroundColor: T.surface,
                borderWidth: 1,
                borderColor: T.border,
              }
            : {}),
          ...(isManager ? { borderLeftWidth: 3, borderLeftColor: "#6366F1" } : {}),
        }}
      >
        <PlayerAvatar player={p} size={48} />
        <View className="flex-1 ml-3">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text className="text-gray-900" style={isDark ? { color: T.text, fontFamily: FONT.bodyBold } : { fontFamily: FONT.bodyBold }}>
              {p.firstName} {p.lastName}
            </Text>
            {isManager && <Ionicons name="shield-checkmark" size={14} color="#6366F1" />}
          </View>
          <View className="flex-row items-center gap-2 mt-1 flex-wrap">
            <View
              className="px-2 py-0.5 rounded-full"
              style={{ backgroundColor: badge.bg, flexDirection: "row", alignItems: "center", gap: 3 }}
            >
              {isManager && <Ionicons name="shield-checkmark" size={10} color={badge.text} />}
              <Text style={{ fontFamily: FONT.bodySemi, color: badge.text }} className="text-xs">
                {badge.label}
              </Text>
            </View>
            {isChessTeam ? (
              p.preferredColor ? (
                <Text
                  className="text-gray-500 text-xs capitalize"
                  style={isDark ? { color: T.textDim } : undefined}
                >
                  {p.preferredColor === "white" ? "♔ White" : p.preferredColor === "black" ? "♚ Black" : "Any color"}
                </Text>
              ) : null
            ) : (
              p.position ? (
                <Text
                  className="text-gray-500 text-xs"
                  style={isDark ? { color: T.textDim } : undefined}
                >
                  {p.position}
                </Text>
              ) : null
            )}
            {p.parentEmail ? (
              <Text
                className="text-gray-400 text-xs"
                style={isDark ? { color: T.textMuted } : undefined}
              >
                {p.parentEmail}
              </Text>
            ) : null}
          </View>
        </View>
        {isChessTeam ? (
          p.chessRating ? (
            <View
              className={`px-2 h-10 rounded-xl items-center justify-center ${isDark ? "" : "bg-gray-100"}`}
              style={isDark ? { backgroundColor: T.surfaceAlt } : undefined}
            >
              <Text className="text-gray-700 text-xs" style={isDark ? { color: T.textDim, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                ELO
              </Text>
              <Text className="text-gray-700 text-xs" style={isDark ? { color: T.text, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                {p.chessRating}
              </Text>
            </View>
          ) : null
        ) : (
          p.jerseyNumber ? (
            <View
              className={`w-10 h-10 rounded-xl items-center justify-center ${isDark ? "" : "bg-gray-100"}`}
              style={isDark ? { backgroundColor: T.surfaceAlt } : undefined}
            >
              <Text className="text-gray-700" style={isDark ? { color: T.text, fontFamily: FONT.bodyBold } : { fontFamily: FONT.bodyBold }}>
                #{p.jerseyNumber}
              </Text>
            </View>
          ) : null
        )}
        {canManageThisPlayer && (
          <View className="flex-row items-center gap-1 ml-2">
            <TouchableOpacity
              onPress={() => openEdit(p)}
              disabled={isDeletingPlayer}
              className="p-2 rounded-lg"
              style={{
                backgroundColor: isDark ? "rgba(37,99,235,0.2)" : "#EFF6FF",
                opacity: isDeletingPlayer ? 0.5 : 1,
              }}
            >
              <Ionicons name="create-outline" size={17} color={isDark ? "#93C5FD" : "#2563EB"} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleDeletePlayer(p)}
              disabled={isDeletingPlayer}
              className="p-2 rounded-lg"
              style={{
                backgroundColor: isDark ? T.dangerBg : "#FEF2F2",
                opacity: isDeletingPlayer ? 0.7 : 1,
              }}
            >
              {isDeletingPlayer ? (
                <IosSpinner size={16} color={isDark ? T.dangerText : "#EF4444"} />
              ) : (
                <Ionicons name="person-remove-outline" size={17} color={isDark ? T.dangerText : "#EF4444"} />
              )}
            </TouchableOpacity>
            {canMoveBetweenOwnTeams ? (
              <TouchableOpacity
                onPress={() => setMoveTarget(p)}
                disabled={isDeletingPlayer}
                accessibilityLabel="Move player to opponent team"
                className="p-2 rounded-lg"
                style={{
                  backgroundColor: isDark ? "rgba(59,130,246,0.18)" : "#EFF6FF",
                  opacity: isDeletingPlayer ? 0.5 : 1,
                }}
              >
                <Ionicons name="swap-horizontal-outline" size={17} color={isDark ? "#60A5FA" : "#2563EB"} />
              </TouchableOpacity>
            ) : null}
            {manageTab === "playing" && !isShowingOpponent ? (
              <TouchableOpacity
                onPress={() => {
                  setRetireNote("");
                  setRetireTarget(p);
                }}
                disabled={isDeletingPlayer}
                accessibilityLabel="Retire player"
                className="px-2.5 py-2 rounded-lg flex-row items-center gap-1"
                style={{
                  backgroundColor: isDark ? "rgba(245,158,11,0.18)" : "#FFFBEB",
                  opacity: isDeletingPlayer ? 0.5 : 1,
                }}
              >
                <Ionicons name="log-out-outline" size={16} color={isDark ? "#FBBF24" : "#D97706"} />
                <Text style={{ fontFamily: FONT.bodyBold, fontSize: 12, color: isDark ? "#FBBF24" : "#D97706" }}>
                  Retire
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </RowWrapper>
    );
  };

  return (
    <View className="flex-1" {...(isDark ? { style: { backgroundColor: T.bg } } : {})}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 pt-4 pb-2">
        <View>
          <Text className="text-lg text-gray-900" style={isDark ? { color: T.text, fontFamily: FONT.heading } : { fontFamily: FONT.heading }}>
            {isShowingOpponent ? "Roster" : "Roster"} (
            {allMembers.length})
          </Text>
          {/* {isShowingOpponent && opponentTeamData?.teamName && (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 2,
              }}
            >
              <View
                style={{
                  backgroundColor: "rgba(59,130,246,0.2)",
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 999,
                }}
              >
                <Text
                  style={{ fontFamily: FONT.bodyMedium, fontSize: 10, color: "#60A5FA" }}
                >
                  {opponentTeamData.teamName}
                </Text>
              </View>
              {loadingOpponentPlayers && (
                <ActivityIndicator
                  size="small"
                  color="#60A5FA"
                  style={{ marginLeft: 6 }}
                />
              )}
            </View>
          )} */}
        </View>
        {canManageActiveTeam && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {canCreateJoinLinkForActiveTeam && (
              <TouchableOpacity
                onPress={openJoinShare}
                className="bg-[#9AEA62] px-3 py-3 rounded-sm flex-row items-center gap-1"
              >
                <Ionicons name="share-social-outline" size={16} color="#081126" />
                <Text className="text-[#081126] text-sm" style={{ fontFamily: FONT.bodyBold }}>Invite</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={openAdd}
              className={`px-4 py-3 rounded-sm flex-row items-center gap-1 ${isDark ? "" : "bg-[#081126]"}`}
              style={
                isDark
                  ? {
                      backgroundColor: "#1E1E24",
                      borderWidth: 1,
                      borderColor: "#2A2A2E",
                    }
                  : undefined
              }
            >
              <Ionicons name="person-add" size={16} color={isDark ? "#F5F5F7" : "#9AEA62"} />
              <Text
                className={`text-sm ${isDark ? "" : "text-[#9AEA62]"}`}
                style={isDark ? { color: "#F5F5F7", fontFamily: FONT.bodyBold } : { fontFamily: FONT.bodyBold }}
              >
                Add Member
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Dual-team toggle when opponent exists */}
      {opponentTeamId && (
        <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
          <View style={{
            flexDirection: "row",
            backgroundColor: isDark ? "#16161A" : "#ced2d5",
            borderRadius: 18,
            padding: 4,
            borderWidth: 1,
            borderColor: isDark ? "#2A2A2E" : "#E2E8F0",
          }}>
            {/* My Team pill */}
            <TouchableOpacity
              onPress={() => { setActiveRoster("myTeam"); setEditingPlayer(null); }}
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                paddingVertical: 10,
                paddingHorizontal: 10,
                borderRadius: 14,
                backgroundColor:
                  activeRoster === "myTeam"
                    ? (isDark ? "#2A2A2E" : "#081126")
                    : "transparent",
                shadowColor: activeRoster === "myTeam" ? (isDark ? "#000" : "#081126") : "transparent",
                shadowOffset: { width: 0, height: 3 },
                shadowOpacity: activeRoster === "myTeam" ? (isDark ? 0.35 : 0.22) : 0,
                shadowRadius: 6,
                elevation: activeRoster === "myTeam" ? 4 : 0,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ fontFamily: FONT.bodyBold, fontSize: 13,
                  color:
                    activeRoster === "myTeam"
                      ? (isDark ? "#F5F5F7" : "#9AEA62")
                      : (isDark ? "#71717A" : "#94A3B8"),
                  flexShrink: 1, }}
              >
                {team?.teamName || "My Team"}
              </Text>
            </TouchableOpacity>

            {/* Divider dot */}
            <View style={{ alignSelf: "center", width: 4, height: 4, borderRadius: 2, backgroundColor: isDark ? "#3F3F46" : "#CBD5E1", marginHorizontal: 2 }} />

            {/* Opponent pill */}
            <TouchableOpacity
              onPress={() => { setActiveRoster("opponent"); setEditingPlayer(null); }}
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                paddingVertical: 10,
                paddingHorizontal: 10,
                borderRadius: 14,
                backgroundColor:
                  activeRoster === "opponent"
                    ? (isDark ? "#2A2A2E" : "#081126")
                    : "transparent",
                shadowColor: activeRoster === "opponent" ? (isDark ? "#000" : "#081126") : "transparent",
                shadowOffset: { width: 0, height: 3 },
                shadowOpacity: activeRoster === "opponent" ? (isDark ? 0.35 : 0.22) : 0,
                shadowRadius: 6,
                elevation: activeRoster === "opponent" ? 4 : 0,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ fontFamily: FONT.bodyBold, fontSize: 13,
                  color:
                    activeRoster === "opponent"
                      ? (isDark ? "#F5F5F7" : "#9AEA62")
                      : (isDark ? "#71717A" : "#94A3B8"),
                  flexShrink: 1, }}
              >
                {opponentTeamData?.teamName || "Opponent"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Team Info */}
      <View className="flex-row items-center gap-2 px-4 mb-2 flex-wrap">
        <Badge
          text={activeTeamData?.sport || team.sport}
          bg={isDark ? "rgba(99,102,241,0.22)" : "#E0E7FF"}
          color={isDark ? "#A5B4FC" : "#3730A3"}
        />
        <Badge
          text={activeTeamData?.teamType || team.teamType}
          bg={isDark ? "rgba(245,158,11,0.18)" : "#FEF3C7"}
          color={isDark ? "#FBBF24" : "#92400E"}
        />
        {(activeTeamData?.ageGroup || team.ageGroup) && (
          <Badge
            text={activeTeamData?.ageGroup || team.ageGroup}
            bg={isDark ? "rgba(34,197,94,0.18)" : "#DCFCE7"}
            color={isDark ? "#86EFAC" : "#166534"}
          />
        )}
        {(activeTeamData?.season || team.season) && (
          <Badge
            text={activeTeamData?.season || team.season}
            bg={isDark ? "rgba(59,130,246,0.2)" : "#DBEAFE"}
            color={isDark ? "#93C5FD" : "#1E40AF"}
          />
        )}
      </View>

      {/* Match Full toggle (owner/manager only, matches court booking Manage screen) */}
      {canManageActiveTeam ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginHorizontal: 16,
            marginBottom: 8,
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: isDark ? T.border : "#E5E7EB",
            backgroundColor: isDark ? T.surface : "#FFFFFF",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons
              name={matchFull ? "checkmark-circle" : "people-outline"}
              size={18}
              color={matchFull ? "#00B665" : isDark ? T.textDim : "#6B7280"}
            />
            <Text style={{ fontFamily: FONT.bodyBold, fontSize: 13, color: isDark ? T.text : "#111827" }}>
              Match Full
            </Text>
          </View>
          <Switch
            value={matchFull}
            disabled={matchFullBusy}
            onValueChange={handleToggleMatchFull}
            trackColor={{ false: isDark ? "#3A3A3C" : "#D1D5DB", true: "#00B665" }}
            thumbColor="#FFFFFF"
          />
        </View>
      ) : null}

      {/* Match Full Confirmation Modal (matches court-booking-manage.jsx) */}
      <Modal
        visible={matchFullModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMatchFullModalOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.52)",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
          onPress={() => setMatchFullModalOpen(false)}
        >
          <Pressable
            style={{
              width: "100%",
              maxWidth: 360,
              borderRadius: 20,
              borderWidth: 1,
              padding: 20,
              backgroundColor: isDark ? "#1C1C1E" : "#FFFFFF",
              borderColor: isDark ? "rgba(255,255,255,0.10)" : "#E5E7EB",
            }}
            onPress={() => {}}
          >
            <Text
              style={{
                fontFamily: FONT.bodyBold,
                fontSize: 11,
                letterSpacing: 0.9,
                color: "#00B665",
                marginBottom: 6,
              }}
            >
              MATCH FULL
            </Text>
            <Text
              style={{
                fontFamily: FONT.display || FONT.bodyBold,
                fontSize: 19,
                fontWeight: "700",
                color: isDark ? "#F5F5F7" : "#111827",
                marginBottom: 8,
              }}
            >
              Making Match Full?
            </Text>
            <Text
              style={{
                fontFamily: FONT.body,
                fontSize: 13.5,
                lineHeight: 20,
                color: isDark ? "rgba(255,255,255,0.68)" : "#6B7280",
                marginBottom: 20,
              }}
            >
              Your public post will be hidden from the Posts feed until you turn Match Full off. Sent invites can still be accepted by your playpals.
            </Text>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity
                onPress={() => setMatchFullModalOpen(false)}
                disabled={matchFullBusy}
                activeOpacity={0.8}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: isDark ? "rgba(255,255,255,0.12)" : "#E5E7EB",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT.bodyBold,
                    fontSize: 14,
                    color: isDark ? "rgba(255,255,255,0.72)" : "#6B7280",
                  }}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmMatchFull}
                disabled={matchFullBusy}
                activeOpacity={0.88}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: "#00B665",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: matchFullBusy ? 0.7 : 1,
                }}
              >
                {matchFullBusy ? (
                  <IosSpinner size={18} color="#FFFFFF" />
                ) : (
                  <Text
                    style={{
                      fontFamily: FONT.bodyBold,
                      fontSize: 14,
                      color: "#FFFFFF",
                    }}
                  >
                    OK
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Move Player Confirmation Modal (between your team & custom opponent team) */}
      <Modal
        visible={Boolean(moveTarget && moveDestTeam)}
        transparent
        animationType="fade"
        onRequestClose={() => !movingPlayer && setMoveTarget(null)}
        statusBarTranslucent
      >
        <Pressable
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", paddingHorizontal: 24 }}
          onPress={() => !movingPlayer && setMoveTarget(null)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: isDark ? "#15171C" : "#FFFFFF",
              borderRadius: 22,
              padding: 20,
              borderWidth: 1,
              borderColor: isDark ? "#262932" : "#E5E7EB",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <Text style={{ fontFamily: FONT.heading, fontSize: 18, color: isDark ? T.text : "#0B1324" }}>
                Move Player
              </Text>
              <TouchableOpacity onPress={() => !movingPlayer && setMoveTarget(null)}>
                <Ionicons name="close" size={22} color={isDark ? T.textDim : "#6B7280"} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontFamily: FONT.body, fontSize: 14.5, lineHeight: 21, color: isDark ? "#D1D5DB" : "#374151", marginBottom: 20 }}>
              Move{" "}
              <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.text : "#0B1324" }}>
                {[moveTarget?.firstName, moveTarget?.lastName].filter(Boolean).join(" ") || "this player"}
              </Text>{" "}
              to{" "}
              <Text style={{ fontFamily: FONT.bodyBold, color: "#00B665" }}>
                {moveDestTeam?.teamName}
              </Text>
              ?
            </Text>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity
                disabled={movingPlayer}
                onPress={() => setMoveTarget(null)}
                activeOpacity={0.8}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: isDark ? "#23262F" : "#F3F4F6",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: isDark ? T.text : "#111827" }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={movingPlayer}
                onPress={() => handleMovePlayerToTeam(moveDestTeam)}
                activeOpacity={0.85}
                style={{
                  flex: 1.3,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: "#9AEA62",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: movingPlayer ? 0.7 : 1,
                }}
              >
                {movingPlayer ? (
                  <IosSpinner size={18} color="#081126" />
                ) : (
                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: "#081126" }}>
                    Move
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Retire Player Modal (matches court-booking-manage.jsx) */}
      <Modal
        visible={Boolean(retireTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => !retireBusy && setRetireTarget(null)}
        statusBarTranslucent
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.52)",
            paddingBottom: keyboardInset,
          }}
        >
          <Pressable style={{ flex: 1 }} onPress={() => !retireBusy && setRetireTarget(null)} />
          <View
            style={{
              backgroundColor: isDark ? "#1C1C1E" : "#FFFFFF",
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: Math.max(24, insets.bottom + 12),
            }}
          >
            <Text style={{ fontFamily: FONT.bodyBold, fontSize: 11, letterSpacing: 0.9, color: "#EF4444", marginBottom: 6 }}>
              RETIRE PLAYER
            </Text>
            <Text style={{ fontFamily: FONT.heading, fontSize: 19, color: isDark ? T.text : "#111827", marginBottom: 6 }}>
              Retire {[retireTarget?.firstName, retireTarget?.lastName].filter(Boolean).join(" ").trim() || retireTarget?.name || "Player"}?
            </Text>
            <Text style={{ fontFamily: FONT.body, fontSize: 13, color: isDark ? T.textDim : "#6B7280", marginBottom: 14 }}>
              They will be moved to the Retired tab. You can add them back anytime.
            </Text>
            <TextInput
              value={retireNote}
              onChangeText={setRetireNote}
              placeholder="Add a note (optional)"
              placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
              multiline
              maxLength={200}
              style={{
                borderWidth: 1,
                borderColor: isDark ? T.border : "#E5E7EB",
                backgroundColor: isDark ? T.inputBg : "#F9FAFB",
                color: isDark ? T.text : "#111827",
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                minHeight: 72,
                textAlignVertical: "top",
                fontFamily: FONT.body,
                fontSize: 14,
                marginBottom: 16,
              }}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity
                onPress={() => setRetireTarget(null)}
                disabled={retireBusy}
                activeOpacity={0.8}
                style={{
                  flex: 1,
                  height: 46,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: isDark ? T.border : "#E5E7EB",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: isDark ? T.textDim : "#6B7280" }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmRetire}
                disabled={retireBusy}
                activeOpacity={0.88}
                style={{
                  flex: 1,
                  height: 46,
                  borderRadius: 12,
                  backgroundColor: "#EF4444",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: retireBusy ? 0.7 : 1,
                }}
              >
                {retireBusy ? (
                  <IosSpinner size={18} color="#FFFFFF" />
                ) : (
                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: "#FFFFFF" }}>
                    Retire Player
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Manage-style 4-tab bar (Requests / Invited / Playing / Retired) */}
      <View
        style={{
          flexDirection: "row",
          marginHorizontal: 16,
          marginBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: isDark ? T.border : "#E5E7EB",
        }}
      >
        {MANAGE_TABS.map((t) => {
          const active = manageTab === t.key;
          const count =
            t.key === "requests"
              ? courtRequests.length
              : t.key === "invited"
                ? invitedMembers.length
                : t.key === "playing"
                  ? playingMembers.length + (!isShowingOpponent ? 1 : 0)
                  : courtRetired.length + teamRetired.length;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setManageTab(t.key)}
              activeOpacity={0.75}
              style={{
                flex: 1,
                alignItems: "center",
                paddingVertical: 10,
                borderBottomWidth: 2,
                borderBottomColor: active ? "#00B665" : "transparent",
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: active ? FONT.bodyBold : FONT.bodySemiBold,
                  fontSize: 12,
                  color: active ? "#00B665" : isDark ? T.textDim : "#6B7280",
                }}
              >
                {`${t.label} (${count})`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {manageTab !== "playing" ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 24,
          }}
          refreshControl={
            <RefreshControl
              refreshing={!!refreshing || courtManageLoading}
              onRefresh={() => {
                handlePullRefresh();
                loadCourtManage();
              }}
              colors={["#081126"]}
              tintColor={isDark ? T.refresh : "#081126"}
            />
          }
        >
          {manageTab === "requests" && courtRequests.length > 0 ? (
            courtRequests.map((req) => (
              <View
                key={req.id}
                style={{
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: isDark ? T.border : "#E5E7EB",
                  backgroundColor: isDark ? T.surface : "#FFFFFF",
                  padding: 14,
                  marginBottom: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      numberOfLines={1}
                      style={{ fontFamily: FONT.heading, fontSize: 16, color: isDark ? T.text : "#111827" }}
                    >
                      {req.name}
                    </Text>
                    <Text style={{ fontFamily: FONT.bodySemiBold, fontSize: 12, color: "#00B665", marginTop: 2 }}>
                      {String(req.skill || "NO SKILL").toUpperCase()}
                      {req.createdAt ? ` · ${formatRequestAgo(req.createdAt)}` : ""}
                    </Text>
                  </View>
                  {canManageActiveTeam ? (
                    decidingReqId === req.id ? (
                      <ActivityIndicator color="#00B665" />
                    ) : (
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <TouchableOpacity
                          onPress={() => handleDecideCourtRequest(req, false)}
                          disabled={!!decidingReqId}
                          style={{
                            borderWidth: 1,
                            borderColor: isDark ? T.border : "#D1D5DB",
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                          }}
                        >
                          <Text style={{ fontFamily: FONT.bodyBold, fontSize: 11, color: isDark ? T.textDim : "#6B7280" }}>
                            DECLINE
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleDecideCourtRequest(req, true)}
                          disabled={!!decidingReqId}
                          style={{
                            backgroundColor: "#00B665",
                            borderRadius: 8,
                            paddingHorizontal: 12,
                            paddingVertical: 7,
                          }}
                        >
                          <Text style={{ fontFamily: FONT.bodyBold, fontSize: 11, color: "#FFFFFF" }}>
                            ACCEPT
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )
                  ) : null}
                </View>
              </View>
            ))
          ) : manageTab === "invited" && invitedMembers.length > 0 ? (
            invitedMembers.map((item) => (
              <View key={String(item._id || item.id)} style={{ marginHorizontal: -16 }}>
                {renderPlayer({ item })}
              </View>
            ))
          ) : manageTab === "retired" && (courtRetired.length > 0 || teamRetired.length > 0) ? (
            <>
              {teamRetired.map((entry) => (
                <View
                  key={`team-ret-${entry.id}`}
                  style={{
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: isDark ? T.border : "#E5E7EB",
                    backgroundColor: isDark ? T.surface : "#FFFFFF",
                    padding: 14,
                    marginBottom: 10,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontFamily: FONT.heading, fontSize: 16, color: isDark ? T.text : "#111827" }}
                      >
                        {entry.name}
                      </Text>
                      <Text style={{ fontFamily: FONT.body, fontSize: 12, color: isDark ? T.textDim : "#6B7280", marginTop: 2 }}>
                        Retired by you
                      </Text>
                    </View>
                    {canManageActiveTeam ? (
                      <TouchableOpacity
                        onPress={() => handleAddBackRetiredTeamMember(entry)}
                        activeOpacity={0.85}
                        style={{
                          backgroundColor: "#00B665",
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 8,
                        }}
                      >
                        <Text style={{ fontFamily: FONT.bodyBold, fontSize: 11, color: "#FFFFFF" }}>
                          ADD BACK
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <View
                    style={{
                      marginTop: 10,
                      borderRadius: 10,
                      backgroundColor: isDark ? "#2A1C1C" : "#FEF2F2",
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONT.bodyMedium,
                        fontSize: 13,
                        color: entry.note ? (isDark ? T.text : "#111827") : isDark ? T.textDim : "#6B7280",
                      }}
                    >
                      {entry.note ? `“${entry.note}”` : "No note added"}
                    </Text>
                  </View>
                </View>
              ))}
              {courtRetired.map((req) => {
              const info = req.retired || req.hostRetired || {};
              const isSelf = Boolean(req.retired);
              return (
                <View
                  key={req.id}
                  style={{
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: isDark ? T.border : "#E5E7EB",
                    backgroundColor: isDark ? T.surface : "#FFFFFF",
                    padding: 14,
                    marginBottom: 10,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{ fontFamily: FONT.heading, fontSize: 16, color: isDark ? T.text : "#111827" }}
                  >
                    {req.name}
                  </Text>
                  <Text style={{ fontFamily: FONT.body, fontSize: 12, color: isDark ? T.textDim : "#6B7280", marginTop: 2 }}>
                    {isSelf ? "Left the game" : "Retired by host"}
                    {info.createdAt ? ` · ${formatRequestAgo(info.createdAt)}` : ""}
                  </Text>
                  <View
                    style={{
                      marginTop: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: isDark ? "#4B2323" : "#FECACA",
                      backgroundColor: isDark ? "#2A1C1C" : "#FEF2F2",
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ fontFamily: FONT.bodyMedium, fontSize: 13, color: info.note ? (isDark ? T.text : "#111827") : (isDark ? T.textDim : "#6B7280") }}>
                      {info.note ? `“${info.note}”` : isSelf ? "No reason given" : "No note added"}
                    </Text>
                  </View>
                </View>
              );
            })}
            </>
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 48 }}>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: isDark ? "rgba(0,182,101,0.14)" : "#ECFDF5",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 12,
                }}
              >
                <Ionicons
                  name={
                    manageTab === "requests"
                      ? "person-add-outline"
                      : manageTab === "invited"
                        ? "paper-plane-outline"
                        : "exit-outline"
                  }
                  size={26}
                  color="#00B665"
                />
              </View>
              <Text style={{ fontFamily: FONT.heading, fontSize: 18, color: isDark ? T.text : "#111827" }}>
                {manageTab === "requests"
                  ? "No join requests yet"
                  : manageTab === "invited"
                    ? "No pending invites"
                    : "No retired players"}
              </Text>
              <Text
                style={{
                  fontFamily: FONT.body,
                  fontSize: 13,
                  color: isDark ? T.textDim : "#6B7280",
                  textAlign: "center",
                  marginTop: 6,
                  paddingHorizontal: 24,
                }}
              >
                {manageTab === "requests"
                  ? "Players who request to join your game will appear here."
                  : manageTab === "invited"
                    ? "Share your team link to invite players to join."
                    : "Players who leave or are retired will appear here."}
              </Text>
              {manageTab !== "retired" && canManageActiveTeam ? (
                <TouchableOpacity
                  onPress={canCreateJoinLinkForActiveTeam ? openJoinShare : openAdd}
                  activeOpacity={0.85}
                  style={{
                    marginTop: 16,
                    backgroundColor: "#9AEA62",
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Ionicons name="person-add-outline" size={16} color="#081126" />
                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 13, color: "#081126" }}>
                    Invite Players
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </ScrollView>
      ) : playingMembers.length === 0 ? (
        refreshing ? (
          // Still loading — show spinner instead of misleading "No members yet"
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="large" color={isDark ? T.refresh : "#081126"} />
          </View>
        ) : !isShowingOpponent ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={handlePullRefresh}
              colors={["#081126"]}
              tintColor={isDark ? T.refresh : "#081126"}
            />
          }
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              padding: 14,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: isDark ? "rgba(0,182,101,0.35)" : "#D1FAE5",
              backgroundColor: isDark ? T.surface : "#FFFFFF",
              gap: 12,
            }}
          >
            {teamHostAvatar ? (
              <ExpoImage
                source={{ uri: teamHostAvatar }}
                style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: "#00B665" }}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  borderWidth: 2,
                  borderColor: "#00B665",
                  backgroundColor: isDark ? "#1B3B2B" : "#ECFDF5",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontFamily: FONT.bodyBold, fontSize: 17, color: "#00B665" }}>
                  {String(teamHostName || "H").trim().charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text
                  numberOfLines={1}
                  style={{ fontFamily: FONT.heading, fontSize: 16, color: isDark ? T.text : "#081126", flexShrink: 1 }}
                >
                  {teamHostName}
                </Text>
                <View
                  style={{
                    backgroundColor: "#00B665",
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 6,
                  }}
                >
                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 10, color: "#FFFFFF", letterSpacing: 0.6 }}>
                    HOST
                  </Text>
                </View>
              </View>
              <Text style={{ fontFamily: FONT.body, fontSize: 12, color: isDark ? T.textDim : "#6B7280", marginTop: 2 }}>
                {isCreatorViewer ? "You · Team Creator" : "Team Creator"}
              </Text>
            </View>
          </View>
          {canManageActiveTeam ? (
            <TouchableOpacity
              onPress={openAdd}
              activeOpacity={0.85}
              style={{
                marginTop: 14,
                alignSelf: "center",
                backgroundColor: "#9AEA62",
                paddingHorizontal: 20,
                paddingVertical: 11,
                borderRadius: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Ionicons name="person-add-outline" size={16} color="#081126" />
              <Text style={{ fontFamily: FONT.bodyBold, fontSize: 13, color: "#081126" }}>
                Add Members
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
        ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingBottom: 20 }}
          refreshControl={
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={handlePullRefresh}
              colors={["#081126"]}
              tintColor={isDark ? T.refresh : "#081126"}
            />
          }
        >
          <ExpoImage
            source={TEAM_EMPTY_ICONS.members}
            style={TEAM_EMPTY_ICON_STYLE}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={0}
          />
          <Text
            className="text-gray-400 text-lg mt-2"
            style={isDark ? { color: T.textMuted } : undefined}
          >
            No members yet
          </Text>
          {canManageActiveTeam && (
            <TouchableOpacity
              onPress={openAdd}
              className="mt-4 bg-[#9AEA62] px-6 py-3 rounded-xl"
            >
              <Text className="text-[#081126]" style={{ fontFamily: FONT.bodyBold }}>Add First Member</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
        )
      ) : (
        <FlashList
          data={playingMembers}
          renderItem={renderPlayer}
          keyExtractor={(item) => String(item._id || item.id)}
          ListHeaderComponent={
            !isShowingOpponent ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginHorizontal: 16,
                  marginBottom: 10,
                  padding: 14,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: isDark ? "rgba(0,182,101,0.35)" : "#D1FAE5",
                  backgroundColor: isDark ? T.surface : "#FFFFFF",
                  gap: 12,
                }}
              >
                {teamHostAvatar ? (
                  <ExpoImage
                    source={{ uri: teamHostAvatar }}
                    style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: "#00B665" }}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      borderWidth: 2,
                      borderColor: "#00B665",
                      backgroundColor: isDark ? "#1B3B2B" : "#ECFDF5",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontFamily: FONT.bodyBold, fontSize: 17, color: "#00B665" }}>
                      {String(teamHostName || "H").trim().charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text
                      numberOfLines={1}
                      style={{ fontFamily: FONT.heading, fontSize: 16, color: isDark ? T.text : "#081126", flexShrink: 1 }}
                    >
                      {teamHostName}
                    </Text>
                    <View
                      style={{
                        backgroundColor: "#00B665",
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: 6,
                      }}
                    >
                      <Text style={{ fontFamily: FONT.bodyBold, fontSize: 10, color: "#FFFFFF", letterSpacing: 0.6 }}>
                        HOST
                      </Text>
                    </View>
                  </View>
                  <Text style={{ fontFamily: FONT.body, fontSize: 12, color: isDark ? T.textDim : "#6B7280", marginTop: 2 }}>
                    {isCreatorViewer ? "You · Team Creator" : "Team Creator"}
                  </Text>
                </View>
              </View>
            ) : null
          }
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 20 }}
          estimatedItemSize={92}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={handlePullRefresh}
              colors={["#081126"]}
              tintColor={isDark ? T.refresh : "#081126"}
            />
          }
        />
      )}

      {/* Add/Edit Player Modal (matches Split Bill New Group keyboard behavior) */}
      <Modal
        visible={showAddModal}
        animationType="slide"
        transparent
        hardwareAccelerated
        onRequestClose={closeModal}
      >
        <View style={{ flex: 1, justifyContent: "flex-end", paddingBottom: addPlayerKeyboardInset, backgroundColor: isDark ? T.overlay : "rgba(8, 17, 38, 0.55)" }}>
          <TouchableOpacity
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            activeOpacity={1}
            onPress={closeModal}
          />
          <View style={{ backgroundColor: isDark ? T.surface : "#fff", borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: addPlayerSheetMaxHeight, width: "100%", overflow: "hidden", flexDirection: "column" }}>
              <View style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 8, flexShrink: 0 }}>
              <View className="flex-row items-center justify-between">
                <View>
                  <Text style={{ fontFamily: FONT.heading, fontSize: 20, color: isDark ? T.text : "#081126" }}>
                    {editingPlayer ? "Edit Member" : "Add Member"}
                  </Text>
                  <Text style={{ fontSize: 12, color: isDark ? T.textMuted : "#9CA3AF", marginTop: 2 }}>
                    {isShowingOpponent ? (opponentTeamData?.teamName || "Opponent Team") : (team?.teamName || "My Team")}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={closeModal}
                  style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6", alignItems: "center", justifyContent: "center" }}
                >
                  <Ionicons name="close" size={20} color={isDark ? T.textDim : "#374151"} />
                </TouchableOpacity>
              </View>
              {!editingPlayer ? (
                <View
                  style={{
                    flexDirection: "row",
                    marginTop: 12,
                    padding: 4,
                    borderRadius: 14,
                    backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                  }}
                >
                  {[
                    { key: "manual", label: "Manual", icon: "person-add-outline" },
                    { key: "contacts", label: "Contacts", icon: "people-outline" },
                  ].map((tab) => {
                    const active = addMode === tab.key;
                    return (
                      <TouchableOpacity
                        key={tab.key}
                        onPress={() => {
                          setAddMode(tab.key);
                          if (tab.key === "contacts" && contactsList.length === 0 && !contactsLoading) {
                            loadPhoneContacts();
                          }
                        }}
                        activeOpacity={0.8}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          paddingVertical: 9,
                          borderRadius: 10,
                          backgroundColor: active ? (isDark ? "#2A2A2E" : "#081126") : "transparent",
                        }}
                      >
                        <Ionicons
                          name={tab.icon}
                          size={15}
                          color={active ? "#9AEA62" : isDark ? T.textDim : "#6B7280"}
                        />
                        <Text
                          style={{
                            fontFamily: FONT.bodyBold,
                            fontSize: 13,
                            color: active ? (isDark ? "#F5F5F7" : "#9AEA62") : isDark ? T.textDim : "#6B7280",
                          }}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
              </View>

              {!editingPlayer && addMode === "contacts" ? (
                <ScrollView
                  style={{ maxHeight: addPlayerScrollMaxHeight, flexGrow: 0, flexShrink: 1 }}
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                  contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 }}
                >
                  {contactsLoading ? (
                    <View style={{ alignItems: "center", paddingVertical: 36 }}>
                      <ActivityIndicator color="#00B665" />
                      <Text style={{ fontFamily: FONT.body, fontSize: 13, color: isDark ? T.textDim : "#6B7280", marginTop: 10 }}>
                        Loading contacts...
                      </Text>
                    </View>
                  ) : contactsPerm !== "granted" ? (
                    <View style={{ alignItems: "center", paddingVertical: 28 }}>
                      <View
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 28,
                          backgroundColor: isDark ? "rgba(0,182,101,0.14)" : "#ECFDF5",
                          alignItems: "center",
                          justifyContent: "center",
                          marginBottom: 12,
                        }}
                      >
                        <Ionicons name="people-outline" size={26} color="#00B665" />
                      </View>
                      <Text style={{ fontFamily: FONT.heading, fontSize: 18, color: isDark ? T.text : "#081126" }}>
                        Sync Contacts
                      </Text>
                      <Text
                        style={{
                          fontFamily: FONT.body,
                          fontSize: 13,
                          color: isDark ? T.textDim : "#6B7280",
                          textAlign: "center",
                          marginTop: 6,
                          paddingHorizontal: 12,
                        }}
                      >
                        {contactsPerm === "denied"
                          ? "Contacts access is off. Enable it in Settings to invite friends from your phone."
                          : "Allow contacts access to pick friends and send them a team invitation."}
                      </Text>
                      <TouchableOpacity
                        onPress={contactsPerm === "denied" ? () => Linking.openSettings() : loadPhoneContacts}
                        activeOpacity={0.85}
                        style={{
                          marginTop: 16,
                          backgroundColor: "#9AEA62",
                          paddingHorizontal: 20,
                          paddingVertical: 11,
                          borderRadius: 12,
                        }}
                      >
                        <Text style={{ fontFamily: FONT.bodyBold, fontSize: 13, color: "#081126" }}>
                          {contactsPerm === "denied" ? "Open Settings" : "Allow Contacts"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          marginBottom: 12,
                        }}
                      >
                        <Ionicons name="search" size={16} color={isDark ? T.textMuted : "#9CA3AF"} />
                        <TextInput
                          value={contactSearch}
                          onChangeText={setContactSearch}
                          placeholder="Search contacts..."
                          placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                          style={{
                            flex: 1,
                            fontFamily: FONT.body,
                            fontSize: 14,
                            color: isDark ? T.text : "#111827",
                            paddingVertical: 10,
                            paddingHorizontal: 8,
                          }}
                        />
                        {contactSearch ? (
                          <TouchableOpacity onPress={() => setContactSearch("")} hitSlop={8}>
                            <Ionicons name="close-circle" size={16} color={isDark ? T.textMuted : "#9CA3AF"} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      {contactsList
                        .filter((c) => {
                          const q = contactSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            c.name.toLowerCase().includes(q) ||
                            c.phone.toLowerCase().includes(q) ||
                            c.email.toLowerCase().includes(q)
                          );
                        })
                        .slice(0, 80)
                        .map((c) => {
                          const selected = selectedContactIds.has(c.id);
                          return (
                            <TouchableOpacity
                              key={c.id}
                              onPress={() => toggleContactSelect(c.id)}
                              activeOpacity={0.8}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                paddingVertical: 10,
                                paddingHorizontal: 10,
                                borderRadius: 14,
                                marginBottom: 6,
                                borderWidth: 1,
                                borderColor: selected ? "#00B665" : isDark ? T.border : "#E5E7EB",
                                backgroundColor: selected
                                  ? isDark
                                    ? "rgba(0,182,101,0.12)"
                                    : "#ECFDF5"
                                  : isDark
                                    ? T.surfaceAlt
                                    : "#FFFFFF",
                              }}
                            >
                              <View
                                style={{
                                  width: 38,
                                  height: 38,
                                  borderRadius: 19,
                                  overflow: "hidden",
                                  backgroundColor: isDark ? "#2A2A2E" : "#E5E7EB",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                {c.avatar ? (
                                  <ExpoImage
                                    source={{ uri: c.avatar }}
                                    style={{ width: 38, height: 38 }}
                                    contentFit="cover"
                                  />
                                ) : (
                                  <Text style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: isDark ? T.text : "#111827" }}>
                                    {c.name.charAt(0).toUpperCase()}
                                  </Text>
                                )}
                              </View>
                              <View style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                                <Text
                                  numberOfLines={1}
                                  style={{ fontFamily: FONT.bodyBold, fontSize: 14, color: isDark ? T.text : "#111827" }}
                                >
                                  {c.name}
                                </Text>
                                <Text
                                  numberOfLines={1}
                                  style={{ fontFamily: FONT.body, fontSize: 12, color: isDark ? T.textDim : "#6B7280", marginTop: 1 }}
                                >
                                  {c.email || c.phone}
                                </Text>
                              </View>
                              <View
                                style={{
                                  width: 24,
                                  height: 24,
                                  borderRadius: 12,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: selected ? "#00B665" : "transparent",
                                  borderWidth: selected ? 0 : 2,
                                  borderColor: isDark ? T.border : "#D1D5DB",
                                }}
                              >
                                {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                    </>
                  )}
                </ScrollView>
              ) : (
              <ScrollView
                ref={playerModalScrollRef}
                style={{ maxHeight: addPlayerScrollMaxHeight, flexGrow: 0, flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={addPlayerKeyboardInset > 0}
                nestedScrollEnabled
                contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 }}
              >
              {/* Player Photo Picker — shown for both add and edit */}
              <View style={{ alignItems: "center", marginBottom: 16 }}>
                  <View style={{ position: "relative" }}>
                    {form.playerImage ? (
                      <ExpoImage
                        source={{ uri: form.playerImage.uri, width: 80, height: 80 }}
                        style={{ width: 80, height: 80, borderRadius: 40 }}
                        contentFit="cover"
                        cachePolicy="none"
                        decodeFormat="rgb"
                      />
                    ) : editingPlayer?.playerimage ? (
                      <ExpoImage
                        source={{ uri: editingPlayer.playerimage, width: 80, height: 80 }}
                        style={{ width: 80, height: 80, borderRadius: 40 }}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        decodeFormat="rgb"
                      />
                    ) : (
                      <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: isDark ? T.surfaceAlt : "#F1F5F9", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: isDark ? T.border : "#E2E8F0", borderStyle: "dashed" }}>
                        <Ionicons name="person-outline" size={32} color={isDark ? T.textMuted : "#94A3B8"} />
                      </View>
                    )}
                    {form.playerImage && (
                      <TouchableOpacity
                        onPress={() => setForm((prev) => ({ ...prev, playerImage: null }))}
                        style={{ position: "absolute", top: -4, right: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center" }}
                      >
                        <Ionicons name="close" size={14} color="white" />
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={{ fontSize: 11, color: isDark ? T.textMuted : "#94A3B8", marginTop: 6, marginBottom: 8 }}>
                    {editingPlayer ? "Change Photo (optional)" : "Player Photo (optional)"}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TouchableOpacity
                      onPress={takePlayerPhoto}
                      style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#081126", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 }}
                    >
                      <Ionicons name="camera-outline" size={16} color="#9AEA62" />
                      <Text style={{ fontFamily: FONT.bodyBold, color: "#9AEA62", fontSize: 12 }}>Camera</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={pickPlayerImage}
                      style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: isDark ? T.surfaceAlt : "#F1F5F9", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 }}
                    >
                      <Ionicons name="image-outline" size={16} color={isDark ? T.textDim : "#374151"} />
                      <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.textDim : "#374151", fontSize: 12 }}>Gallery</Text>
                    </TouchableOpacity>
                  </View>
                </View>

              {/* Team Selector — shown when both teams are self-owned (matching frontend AddPlayerModel.jsx) */}
              {isSelfOwnedOpponent &&
                teamOptionsForModal &&
                teamOptionsForModal.length > 1 &&
                !editingPlayer && (
                  <View
                    style={{ padding: 12, borderRadius: 8, marginBottom: 12 }}
                  >
                    <Text
                      style={{ fontFamily: FONT.bodyMedium, fontSize: 13,
                        color: isDark ? T.text : "#111827",
                        marginBottom: 8, }}
                    >
                      Adding player to:
                    </Text>
                    <View
                      className={isDark ? "p-1 rounded-xl" : "bg-gray-300 p-1 rounded-xl"}
                      style={{
                        flexDirection: "row",
                        gap: 8,
                        ...(isDark ? { backgroundColor: T.surfaceAlt } : {}),
                      }}
                    >
                      {teamOptionsForModal.map((opt) => (
                        <TouchableOpacity
                          
                          key={opt.id}
                          onPress={() => setModalSelectedTeamId(opt.id)}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            paddingHorizontal: 12,
                            borderRadius: 8,
                            alignItems: "center",
                            borderWidth: 1,
                            backgroundColor:
                              modalSelectedTeamId === opt.id
                                ? "#232323"
                                : (isDark ? T.surface : "#ffffff"),
                            borderColor:
                              modalSelectedTeamId === opt.id
                                ? opt.isCurrent
                                  ? "#567342"
                                  : "#d1d6df"
                                : (isDark ? T.border : "#D1D5DB"),
                            ...(modalSelectedTeamId === opt.id
                              ? {
                                  shadowColor: opt.isCurrent
                                    ? "#9AEA62"
                                    : "#3B82F6",
                                  shadowOffset: { width: 0, height: 2 },
                                  shadowOpacity: 0.2,
                                  shadowRadius: 4,
                                  elevation: 3,
                                }
                              : {}),
                          }}
                        >
                          <Text
                            style={{ fontFamily: FONT.bodySemi, fontSize: 13,
                              color:
                                modalSelectedTeamId === opt.id
                                  ? "#eaedf4"
                                  : (isDark ? T.textMuted : "#97999c"), }}
                            numberOfLines={1}
                          >
                            {opt.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

              {formErrors.submit ? (
                <View style={{ backgroundColor: isDark ? T.dangerBg : "#FEE2E2", borderRadius: 10, padding: 10, marginBottom: 10 }}>
                  <Text style={{ color: isDark ? T.dangerText : "#DC2626", fontSize: 13, textAlign: "center" }}>{formErrors.submit}</Text>
                </View>
              ) : null}

              <View className="flex-row gap-3 mb-3">
                <View className="flex-1">
                  <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                    FIRST NAME *
                  </Text>
                  <TextInput
                    value={form.firstName}
                    onChangeText={(v) => {
                      setForm({ ...form, firstName: v });
                      if (formErrors.firstName || formErrors.submit) clearFieldError("firstName");
                    }}
                    placeholder="First name"
                    placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                    style={{
                      fontFamily: FONT.body,
                      backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                      borderRadius: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      fontSize: 15,
                      color: isDark ? T.text : "#111827",
                      ...(formErrors.firstName ? { borderWidth: 1, borderColor: "#EF4444" } : {}),
                    }}
                  />
                  {formErrors.firstName ? (
                    <Text style={{ color: "#EF4444", fontSize: 11, marginTop: 3, marginLeft: 4 }}>{formErrors.firstName}</Text>
                  ) : null}
                </View>
                <View className="flex-1">
                  <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                    LAST NAME
                  </Text>
                  <TextInput
                    value={form.lastName}
                    onChangeText={(v) => {
                      setForm({ ...form, lastName: v });
                      if (formErrors.lastName || formErrors.submit) clearFieldError("lastName");
                    }}
                    style={{
                      fontFamily: FONT.body,
                      backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                      borderRadius: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      fontSize: 15,
                      color: isDark ? T.text : "#111827",
                      ...(formErrors.lastName ? { borderWidth: 1, borderColor: "#EF4444" } : {}),
                    }}
                    placeholder="Last name (optional)"
                    placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                  />
                  {formErrors.lastName ? (
                    <Text style={{ color: "#EF4444", fontSize: 11, marginTop: 3, marginLeft: 4 }}>{formErrors.lastName}</Text>
                  ) : null}
                </View>
              </View>

              {form.role === "player" && (
                <View className={isFootballTeam ? "mb-3" : "flex-row gap-3 mb-3"}>
                  {isChessTeam ? (
                    <>
                      <View className="flex-1">
                        <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                          ELO RATING
                        </Text>
                        <TextInput
                          value={form.chessRating}
                          onChangeText={(v) => setForm({ ...form, chessRating: v })}
                          className={isDark ? "rounded-xl px-4 py-3" : "bg-gray-100 rounded-xl px-4 py-3"}
                          style={isDark ? { backgroundColor: T.inputBg, color: T.text, fontFamily: FONT.body } : { color: "#111827", fontFamily: FONT.body }}
                          placeholder="e.g. 1200"
                          placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                          keyboardType="number-pad"
                        />
                      </View>
                      <View className="flex-1">
                        <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                          PREFERRED COLOR
                        </Text>
                        <View className="flex-row gap-1">
                          {["white", "black", "any"].map((c) => (
                            <TouchableOpacity
                              key={c}
                              onPress={() => setForm({ ...form, preferredColor: c })}
                              style={{
                                flex: 1,
                                paddingVertical: 10,
                                borderRadius: 12,
                                alignItems: "center",
                                backgroundColor: form.preferredColor === c ? "#081126" : (isDark ? T.inputBg : "#F3F4F6"),
                              }}
                            >
                              <Text style={{ fontFamily: FONT.bodyBold, fontSize: 12, color: form.preferredColor === c ? "#9AEA62" : (isDark ? T.textDim : "#6B7280"), textTransform: "capitalize" }}>
                                {c === "white" ? "♔" : c === "black" ? "♚" : "Any"}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    </>
                  ) : isFootballTeam ? (
                    <>
                      <View style={{ marginBottom: 12 }}>
                        <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                          POSITION {form.position ? `· ${form.position}` : ""}
                        </Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                          {FOOTBALL_PLAYER_POSITIONS.map((opt) => {
                            const active = form.position === opt.code;
                            return (
                              <TouchableOpacity
                                key={opt.code}
                                onPress={() => setForm({ ...form, position: active ? "" : opt.code })}
                                style={{
                                  minWidth: 52,
                                  paddingHorizontal: 10,
                                  paddingVertical: 8,
                                  borderRadius: 10,
                                  alignItems: "center",
                                  backgroundColor: active
                                    ? (isDark ? "rgba(154,234,98,0.18)" : "#081126")
                                    : (isDark ? T.inputBg : "#F3F4F6"),
                                  borderWidth: 1,
                                  borderColor: active
                                    ? (isDark ? "rgba(154,234,98,0.55)" : "#081126")
                                    : "transparent",
                                }}
                              >
                                <Text
                                  style={{ fontFamily: FONT.bodyBold, fontSize: 12,
                                    color: active
                                      ? "#9AEA62"
                                      : (isDark ? T.textDim : "#374151"), }}
                                >
                                  {opt.code}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        {form.position ? (
                          <Text style={{ marginTop: 6, fontSize: 11, color: isDark ? T.textMuted : "#6B7280" }}>
                            {FOOTBALL_PLAYER_POSITIONS.find((p) => p.code === form.position)?.label || form.position}
                          </Text>
                        ) : (
                          <Text style={{ marginTop: 6, fontSize: 11, color: isDark ? T.textMuted : "#9CA3AF" }}>
                            Tap a role — used for lineup pitch placement
                          </Text>
                        )}
                      </View>
                      <View style={{ maxWidth: 140 }}>
                        <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                          JERSEY #
                        </Text>
                        <TextInput
                          value={form.jerseyNumber}
                          onChangeText={(v) => {
                            setForm({ ...form, jerseyNumber: v });
                            if (formErrors.jerseyNumber || formErrors.submit) clearFieldError("jerseyNumber");
                          }}
                          placeholder="0–99"
                          placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                          keyboardType="number-pad"
                          style={{
                            fontFamily: FONT.body,
                            backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                            borderRadius: 12,
                            paddingHorizontal: 16,
                            paddingVertical: 12,
                            fontSize: 15,
                            color: isDark ? T.text : "#111827",
                            ...(formErrors.jerseyNumber ? { borderWidth: 1, borderColor: "#EF4444" } : {}),
                          }}
                        />
                        {formErrors.jerseyNumber ? (
                          <Text style={{ color: "#EF4444", fontSize: 11, marginTop: 3, marginLeft: 4 }}>{formErrors.jerseyNumber}</Text>
                        ) : null}
                      </View>
                    </>
                  ) : (
                    <>
                      <View className="flex-1">
                        <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                          POSITION
                        </Text>
                        <TextInput
                          value={form.position}
                          onChangeText={(v) => setForm({ ...form, position: v })}
                          className={isDark ? "rounded-xl px-4 py-3" : "bg-gray-100 rounded-xl px-4 py-3"}
                          style={isDark ? { backgroundColor: T.inputBg, color: T.text, fontFamily: FONT.body } : { color: "#111827", fontFamily: FONT.body }}
                          placeholder="Position"
                          placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                        />
                      </View>
                      <View className="flex-1">
                        <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                          JERSEY #
                        </Text>
                        <TextInput
                          value={form.jerseyNumber}
                          onChangeText={(v) => {
                            setForm({ ...form, jerseyNumber: v });
                            if (formErrors.jerseyNumber || formErrors.submit) clearFieldError("jerseyNumber");
                          }}
                          placeholder="0–99"
                          placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                          keyboardType="number-pad"
                          style={{
                            fontFamily: FONT.body,
                            backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                            borderRadius: 12,
                            paddingHorizontal: 16,
                            paddingVertical: 12,
                            fontSize: 15,
                            color: isDark ? T.text : "#111827",
                            ...(formErrors.jerseyNumber ? { borderWidth: 1, borderColor: "#EF4444" } : {}),
                          }}
                        />
                        {formErrors.jerseyNumber ? (
                          <Text style={{ color: "#EF4444", fontSize: 11, marginTop: 3, marginLeft: 4 }}>{formErrors.jerseyNumber}</Text>
                        ) : null}
                      </View>
                    </>
                  )}
                </View>
              )}

              <View
                onLayout={(e) => {
                  emailFieldY.current = e.nativeEvent.layout.y;
                }}
              >
                <Text className="text-gray-500 text-xs mb-1" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                  CONTACT EMAIL
                </Text>
                <TextInput
                  value={form.parentEmail}
                  onChangeText={(v) => {
                    setForm({ ...form, parentEmail: v });
                    if (formErrors.parentEmail || formErrors.submit) clearFieldError("parentEmail");
                  }}
                  onFocus={() => scrollToFieldY(playerModalScrollRef, emailFieldY.current)}
                  style={{
                    fontFamily: FONT.body,
                    backgroundColor: isDark ? T.inputBg : "#F3F4F6",
                    borderRadius: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    fontSize: 15,
                    color: isDark ? T.text : "#111827",
                    marginBottom: formErrors.parentEmail ? 4 : 12,
                    ...(formErrors.parentEmail ? { borderWidth: 1, borderColor: "#EF4444" } : {}),
                  }}
                  placeholder="Email"
                  placeholderTextColor={isDark ? T.textMuted : "#9CA3AF"}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                {formErrors.parentEmail ? (
                  <Text style={{ color: "#EF4444", fontSize: 11, marginBottom: 12, marginLeft: 4 }}>{formErrors.parentEmail}</Text>
                ) : null}
              </View>

              <Text className="text-gray-500 text-xs mb-2" style={isDark ? { color: T.textMuted, fontFamily: FONT.headingSemi } : { fontFamily: FONT.headingSemi }}>
                ROLE
              </Text>
              <View className="flex-row gap-2 mb-2">
                {["player", "manager", "spectator"].map((r) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setForm({ ...form, role: r })}
                    className="flex-1 py-2.5 rounded-xl items-center"
                    style={{ backgroundColor: form.role === r ? "#081126" : (isDark ? T.inputBg : "#F3F4F6") }}
                  >
                    <Text style={{ fontFamily: FONT.bodyBold, color: form.role === r ? "#9AEA62" : (isDark ? T.textDim : "#6B7280") }} className="capitalize text-sm">
                      {r}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {form.role === "manager" && (
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, backgroundColor: isDark ? "rgba(99,102,241,0.18)" : "#EEF2FF", borderRadius: 10, padding: 9, marginBottom: 12, borderWidth: 1, borderColor: isDark ? "rgba(99,102,241,0.35)" : "#C7D2FE" }}>
                  <Ionicons name="shield-checkmark-outline" size={14} color={isDark ? "#A5B4FC" : "#4F46E5"} style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, fontSize: 11, color: isDark ? "#C7D2FE" : "#3730A3", lineHeight: 16 }}>
                    Full owner access — can start/end games, record scores, schedule events, assign tasks, and go live.
                  </Text>
                </View>
              )}
              {form.role === "spectator" && (
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, backgroundColor: isDark ? "rgba(245,158,11,0.14)" : "#FFFBEB", borderRadius: 10, padding: 9, marginBottom: 12, borderWidth: 1, borderColor: isDark ? "rgba(245,158,11,0.35)" : "#FDE68A" }}>
                  <Ionicons name="eye-outline" size={14} color={isDark ? "#FBBF24" : "#92400E"} style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, fontSize: 11, color: isDark ? "#FDE68A" : "#78350F", lineHeight: 16 }}>
                    View only — can see team info but cannot edit or score.
                  </Text>
                </View>
              )}
              {form.role === "player" && (
                <View style={{ marginBottom: 4 }} />
              )}
              </ScrollView>
              )}

              <View
                style={{
                  paddingHorizontal: 24,
                  paddingTop: 12,
                  paddingBottom: playerFooterBottomPad,
                  borderTopWidth: 1,
                  borderTopColor: isDark ? T.borderSubtle : "#F3F4F6",
                  backgroundColor: isDark ? T.surface : "#fff",
                  flexShrink: 0,
                }}
              >
                {!editingPlayer && addMode === "contacts" ? (
                  <TouchableOpacity
                    onPress={handleSendContactInvites}
                    disabled={invitingContacts || selectedContactIds.size === 0}
                    className="bg-[#9AEA62] py-4 rounded-xl items-center"
                    style={{ opacity: invitingContacts || selectedContactIds.size === 0 ? 0.5 : 1 }}
                  >
                    {invitingContacts ? (
                      <ActivityIndicator color="#081126" />
                    ) : (
                      <Text className="text-[#081126] text-base" style={{ fontFamily: FONT.bodyBold }}>
                        {selectedContactIds.size > 1
                          ? `Send Invitations (${selectedContactIds.size})`
                          : "Send Invitation"}
                      </Text>
                    )}
                  </TouchableOpacity>
                ) : (
                <TouchableOpacity
                  onPress={handleSave}
                  disabled={saving}
                  className="bg-[#9AEA62] py-4 rounded-xl items-center"
                  style={{ opacity: saving ? 0.6 : 1 }}
                >
                  {saving ? (
                    <ActivityIndicator color="#081126" />
                  ) : (
                    <Text className="text-[#081126] text-base" style={{ fontFamily: FONT.bodyBold }}>
                      {editingPlayer ? "Update" : "Add Member"}
                    </Text>
                  )}
                </TouchableOpacity>
                )}
              </View>
          </View>
        </View>
      </Modal>

      <BottomSheet
        ref={joinShareSheetRef}
        index={-1}
        snapPoints={["85%"]}
        enableDynamicSizing={false}
        enablePanDownToClose
        backdropComponent={renderSheetBackdrop}
        backgroundStyle={{
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          backgroundColor: isDark ? T.surface : "#FFFFFF",
        }}
        handleIndicatorStyle={{ backgroundColor: isDark ? T.border : "#E5E7EB", width: 40 }}
        onChange={(idx) => { if (idx === -1) setShowJoinShareModal(false); }}
      >
        <BottomSheetScrollView
          contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: Math.max(insets.bottom + 16, 20), alignItems: "center" }}
        >
            <TouchableOpacity
              onPress={closeJoinShare}
              style={{ position: "absolute", top: 4, right: 12, width: 34, height: 34, borderRadius: 17, backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6", alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={18} color={isDark ? T.textDim : "#374151"} />
            </TouchableOpacity>

            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "#081126", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
              <Ionicons name="qr-code-outline" size={26} color="#9AEA62" />
            </View>
            <Text style={{ fontFamily: FONT.heading, color: isDark ? T.text : "#081126", fontSize: 20, textAlign: "center" }}>
              Share Team Join QR
            </Text>
            <Text style={{ color: isDark ? T.textDim : "#6B7280", fontSize: 13, textAlign: "center", marginTop: 6, marginBottom: 18 }}>
              Players can scan this and complete their roster details.
            </Text>

            {inviteTeamOptions.length > 1 && (
              <View style={{ width: "100%", marginBottom: 18 }}>
                <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.textDim : "#374151", fontSize: 12, marginBottom: 8 }}>
                  Invite players to
                </Text>
                <View style={{ flexDirection: "row", backgroundColor: isDark ? T.segmentBg : "#E5E7EB", borderRadius: 14, padding: 4, gap: 8 }}>
                  {inviteTeamOptions.map((option) => {
                    const isSelected = joinShareTeamId === option.id;
                    return (
                      <TouchableOpacity
                        key={option.id}
                        onPress={async () => {
                          setJoinShareTeamId(option.id);
                          await fetchJoinShareData(option.id);
                        }}
                        style={{
                          flex: 1,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: 10,
                          alignItems: "center",
                          backgroundColor: isSelected ? "#081126" : (isDark ? T.surface : "#FFFFFF"),
                          borderWidth: 1,
                          borderColor: isSelected ? option.accent : (isDark ? T.border : "#D1D5DB"),
                        }}
                      >
                        <Text
                          style={{ fontFamily: FONT.bodyBold, color: isSelected ? option.accent : (isDark ? T.textDim : "#6B7280"),
                            fontSize: 13, }}
                          numberOfLines={1}
                        >
                          {option.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {joinShareLoading ? (
              <View style={{ height: 210, alignItems: "center", justifyContent: "center" }}>
                <ActivityIndicator size="large" color={isDark ? T.refresh : "#081126"} />
              </View>
            ) : joinShareUrl ? (
              <>
                <View style={{ width: "100%", backgroundColor: isDark ? T.surfaceAlt : "#F8FAFC", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 }}>
                  <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.textMuted : "#6B7280", fontSize: 11, marginBottom: 2 }}>
                    Selected team
                  </Text>
                  <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.text : "#081126", fontSize: 15 }}>
                    {selectedInviteTeam?.name || team?.teamName || "My Team"}
                  </Text>
                </View>
                <View style={{ padding: 14, backgroundColor: isDark ? "#FFFFFF" : "#fff", borderRadius: 16, borderWidth: 1, borderColor: isDark ? T.border : "#E5E7EB" }}>
                  <QRCode value={joinShareUrl} size={190} />
                </View>
                <View style={{ width: "100%", backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6", borderRadius: 12, padding: 12, marginTop: 16 }}>
                  <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.textDim : "#374151", fontSize: 12, marginBottom: 4 }}>Join link</Text>
                  <Text style={{ color: isDark ? T.textMuted : "#6B7280", fontSize: 12 }} numberOfLines={3}>{joinShareUrl}</Text>
                </View>
                <TouchableOpacity
                  onPress={handleShareJoinLink}
                  style={{ width: "100%", marginTop: 16, backgroundColor: "#9AEA62", borderRadius: 14, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 }}
                >
                  <Ionicons name="share-social-outline" size={18} color="#081126" />
                  <Text style={{ fontFamily: FONT.bodyBold, color: "#081126", fontSize: 15 }}>Share Link</Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text style={{ fontFamily: FONT.bodyBold, color: isDark ? T.dangerText : "#EF4444", paddingVertical: 24 }}>Could not create join link.</Text>
            )}
        </BottomSheetScrollView>
      </BottomSheet>
    </View>
  );
}

// =============================================
// SCHEDULE TAB - Full CRUD
// =============================================
