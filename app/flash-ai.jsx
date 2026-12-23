import { Ionicons } from "@expo/vector-icons";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Speech from "expo-speech";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import FlashAIPlanCard from "@/components/FlashAIPlanCard";
import FlashAICourtCards from "@/components/FlashAICourtCards";
import FlashAICourtDetailCard from "@/components/FlashAICourtDetailCard";
import FlashAIRequirementForm from "@/components/FlashAIRequirementForm";
import FlashAINotificationList from "@/components/FlashAINotificationList";
import FlashAICalendarCard from "@/components/FlashAICalendarCard";
import FlashAIEventCards from "@/components/FlashAIEventCards";
import FlashAIEventDetailCard from "@/components/FlashAIEventDetailCard";
import FlashAIEventNotificationList from "@/components/FlashAIEventNotificationList";
import { FlashAIEventInbox, FlashAIEventSent, FlashAIEventThread } from "@/components/FlashAIEventMessages";
import FlashAIEventCreateCard from "@/components/FlashAIEventCreateCard";
import { normalizeCalendarEvent, openInGoogleCalendar } from "@/lib/flashAICalendar";
import {
  attendEvent as rsvpEvent,
  createEventParams,
  loadEventCard,
  markEventNotificationsRead,
  sendEventMessage,
} from "@/lib/flashAIEvents";
import { cachedLocation, getLiveLocation, locationHint, wantsLocation } from "@/lib/flashAILocation";
import { getDmMessagesAPI } from "@/services/EventsDmApi";
import {
  applyNotificationUpdate,
  loadNotificationDigest,
  markNotificationsUsed,
  openNotificationItem,
  rankNotifications,
  resolveNotificationTargets,
  toNotificationDigest,
  wantsNotifications,
} from "@/lib/flashAINotifications";
import { FlashAILocationPickerCard, FlashAILogoPickerCard } from "@/components/FlashAITeamPickers";
import { loadNearbyCourts, matchShownCourt, summarizeCourtsForAI } from "@/lib/flashAICourts";
import { saveTeamExpense } from "@/lib/flashAITeamBills";
import { postTeamRequirement, retireTeamPlayer, setTeamVisibility } from "@/lib/flashAITeamActions";
import { fonts } from "@/constants/typography";
import { useBackendAuth } from "@/context/BackendAuthContext";
import {
  flashAIRefs,
  getFlashAIState,
  resetFlashAIConversation,
  setFlashAIState,
  stopFlashAICall,
  useFlashAIState,
} from "@/lib/flashAISession";
import { emitAIRefresh } from "@/lib/aiEvents";
import { runFlashAIActions } from "@/lib/flashAIActions";
import { getLastScreen } from "@/lib/flashAIScreen";
import { markFlashAIUsed } from "@/lib/flashAINudge";
import { createVapiClient, getVapiAssistantId, isVapiAvailable } from "@/lib/vapiClient";
import {
  bindFlashAIVapiAPI,
  endFlashAISessionAPI,
  flashAIErrorMessage,
  getFlashAIConfigAPI,
  getFlashAIGreetingAPI,
  getFlashAIQueuedActionsAPI,
  getFlashAISessionPlanAPI,
  sendFlashAIMessageAPI,
  shareFlashAICourtsAPI,
  shareFlashAINotificationsAPI,
  transcribeFlashAIAudioAPI,
  updateFlashAIContextAPI,
} from "@/services/FlashAIApi";

const INK = "#111111";
const MUTED = "#8A8A86";
const SOFT = "#B4B4AF";
const PAPER = "#F4F4F1";
const LINE = "#E4E4DF";

const SUGGESTIONS = [
  { label: "My teams", prompt: "List my teams" },
  { label: "Next game", prompt: "When is our next game?" },
  { label: "Who owes me", prompt: "Who owes me money in my bill groups?" },
  { label: "Team name ideas", prompt: "Suggest some cool team names" },
];

const firstNameOf = (user) => {
  const raw = user?.firstName || user?.fullName || user?.name || user?.username || "";
  const first = String(raw).trim().split(/\s+/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : "";
};

const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

const LOCAL_GREETINGS = {
  morning: { leads: ["Good morning,", "Morning,"], lines: ["Fresh day, fresh plays. What are we working on?", "Ready to get your teams sorted?"] },
  afternoon: { leads: ["Good afternoon,", "Hey there,"], lines: ["What can I take off your plate?", "Teams, schedules, bills, or a few team-name ideas?"] },
  evening: { leads: ["Good evening,", "Evening,"], lines: ["What's the game plan tonight?", "Wrapping up? I can check games, players or bills."] },
  night: { leads: ["Still up,", "Hey night owl,"], lines: ["Planning tomorrow's lineup? I'm all ears.", "Quiet hours are perfect for planning."] },
};

/** Offline fallback; the server greeting (memory, upcoming match, recent topics) replaces it when it arrives. */
const buildGreeting = (name) => {
  const h = new Date().getHours();
  const part = h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 22 ? "evening" : "night";
  const lead = pickOne(LOCAL_GREETINGS[part].leads);
  const line = pickOne(LOCAL_GREETINGS[part].lines);
  const bare = lead.replace(/,$/, "");
  return {
    lead: name ? lead : bare,
    italic: name || "",
    subtitle: line,
    spoken: `${bare}${name ? `, ${name}` : ""}${part === "night" && lead.startsWith("Still") ? "?" : "."} ${line}`,
  };
};

const GREETING_WAIT_MS = 1500;
const LISTENING_LINES = ["I'm listening.", "Go ahead, I'm all ears.", "Ready when you are."];

/** Whether the phone's microphone is on and its audio track is being sent to Vapi (Daily). */
const micStatus = (client) => {
  try {
    const daily = client.getDailyCallObject?.();
    if (!daily) return { sending: false, reason: "no-call-object" };
    const localOn = daily.localAudio?.() !== false;
    const local = daily.participants?.()?.local;
    const audioState = local?.tracks?.audio?.state || null;
    const sending = localOn && audioState !== "off" && audioState !== "blocked" && audioState !== "interrupted";
    return { sending, localOn, audioState };
  } catch (err) {
    return { sending: false, reason: String(err?.message || err) };
  }
};

const TEAM_ACTIONS = new Set(["add_team_expense", "retire_player", "set_team_visibility", "post_team_requirement"]);
const LOCAL_ACTIONS = new Set([
  "show_courts",
  "pick_location",
  "pick_logo",
  "show_court_detail",
  "show_notifications",
  "update_notifications",
  "open_notification",
  "add_to_calendar",
]);
const EVENT_ACTIONS = new Set([
  "show_events",
  "show_event_detail",
  "attend_event",
  "open_event",
  "show_event_notifications",
  "mark_event_notifications_read",
  "show_event_messages",
  "show_event_thread",
  "send_event_message",
  "event_create_link",
]);
const EVENT_TOOLS = new Set([
  "find_events",
  "show_event_details",
  "attend_event",
  "open_event",
  "get_event_notifications",
  "mark_event_notifications_read",
  "get_event_messages",
  "reply_event_message",
  "open_event_creation",
]);
const NOTIFICATION_TOOLS = new Set(["get_notifications", "update_notifications", "open_notification"]);

const TOOL_LABELS = {
  get_current_context: "Screen",
  list_my_teams: "Your teams",
  list_my_court_bookings: "Court bookings",
  get_upcoming_matches: "Upcoming matches",
  show_nearby_courts: "Courts near you",
  show_court_details: "Court details",
  get_notifications: "Notifications",
  update_notifications: "Notifications updated",
  open_notification: "Opened notification",
  add_to_calendar: "Google Calendar",
  find_events: "Events",
  show_event_details: "Event details",
  attend_event: "RSVP",
  open_event: "Opened event",
  get_event_notifications: "Event updates",
  mark_event_notifications_read: "Marked read",
  get_event_messages: "Event messages",
  reply_event_message: "Reply",
  open_event_creation: "Create event",
  get_team_overview: "Team details",
  get_team_roster: "Roster",
  resolve_player: "Player lookup",
  get_team_schedule: "Schedule",
  list_my_bill_groups: "Bill groups",
  get_bill_balances: "Balances",
  get_help_answer: "Help docs",
  navigate: "Opened screen",
  get_plan_status: "Status",
  cancel_plan: "Cancelled",
  confirm_plan: "Confirmed",
};

const statusText = (phase, live) => {
  if (phase === "listening") return live ? "Listening… just talk" : "Listening… tap to send";
  if (phase === "thinking") return "Thinking…";
  if (phase === "speaking") return live ? "Speaking… tap to end" : "Speaking… tap to interrupt";
  return "Tap to start talking";
};

const MIN_RECORDING_MS = 700;
const MAX_RECORDING_MS = 45000;

// Live talk: the turn ends on its own after a pause, then Flash AI listens again after replying.
const RECORDER_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };
const METER_INTERVAL_MS = 150;
const SPEECH_DB = -40;
const SILENCE_MS = 1300;
const NO_SPEECH_MS = 8000;
const NO_METERING_MS = 1500;
const MAX_MISSES = 2;

// Outer capsule heights for the waveform (left → right), matching the reference layout.
const BAR_HEIGHTS = [26, 46, 72, 98, 70, 52, 64, 46, 30];

function WaveBar({ height, scale }) {
  const inner = Math.max(10, Math.round(height * 0.62));
  return (
    <View style={[styles.barShadow, { height }]}>
      <LinearGradient
        colors={["#FFFFFF", "#ECECE8"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.barOuter, { height }]}
      >
        <Animated.View
          style={[
            styles.barInner,
            { height: inner, transform: [{ scaleY: scale }] },
          ]}
        />
      </LinearGradient>
    </View>
  );
}

/** Pill waveform: breathes when idle, jitters while listening/speaking, pulses while thinking. */
function Waveform({ phase }) {
  const scales = useRef(BAR_HEIGHTS.map(() => new Animated.Value(1))).current;

  useEffect(() => {
    let timer = null;
    let loop = null;
    scales.forEach((s) => s.stopAnimation());

    if (phase === "idle") {
      loop = Animated.loop(
        Animated.stagger(
          90,
          scales.map((s) =>
            Animated.sequence([
              Animated.timing(s, { toValue: 0.72, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
              Animated.timing(s, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            ]),
          ),
        ),
      );
      loop.start();
    } else if (phase === "thinking") {
      loop = Animated.loop(
        Animated.stagger(
          70,
          scales.map((s) =>
            Animated.sequence([
              Animated.timing(s, { toValue: 0.4, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.timing(s, { toValue: 0.9, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            ]),
          ),
        ),
      );
      loop.start();
    } else {
      const tick = () => {
        Animated.parallel(
          scales.map((s) =>
            Animated.timing(s, {
              toValue: 0.3 + Math.random() * 0.75,
              duration: 140,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ),
        ).start();
      };
      tick();
      timer = setInterval(tick, 150);
    }

    return () => {
      if (timer) clearInterval(timer);
      loop?.stop();
    };
  }, [phase, scales]);

  return (
    <View style={styles.waveRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {BAR_HEIGHTS.map((h, i) => (
        <WaveBar key={i} height={h} scale={scales[i]} />
      ))}
    </View>
  );
}

function RoundButton({ icon, onPress, label, size = 46, iconSize = 20 }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.roundBtn, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Ionicons name={icon} size={iconSize} color={INK} />
    </TouchableOpacity>
  );
}

function MicButton({ phase, live, onPress, disabled }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const active = phase === "listening";
  const showStop = active || live;

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const haloScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const haloOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });

  return (
    <View style={styles.micWrap}>
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.micPulse, { opacity: haloOpacity, transform: [{ scale: haloScale }] }]}
        />
      ) : null}
      <View style={styles.micHalo} pointerEvents="none" />
      <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={live ? "End conversation" : active ? "Stop and send" : "Start talking"}
        accessibilityState={{ disabled }}
      >
        <LinearGradient
          colors={showStop ? ["#B3261E", "#6E0F0B"] : ["#4A0D0E", "#1E0505"]}
          start={{ x: 0.3, y: 0 }}
          end={{ x: 0.7, y: 1 }}
          style={styles.mic}
        >
          {phase === "thinking" ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Ionicons name={showStop ? "stop" : "mic"} size={showStop ? 24 : 28} color="#FFFFFF" />
          )}
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

function Message({ item, onPlanChange, onOpenCourt, onPickLocation, onPickLogo, onPostRequirement, onUpdateMessage, notificationHandlers, onAddToCalendar, eventHandlers }) {
  if (item.role === "user") {
    return (
      <View style={styles.userRow}>
        <Text style={styles.userText}>{item.text}</Text>
      </View>
    );
  }
  return (
    <View style={styles.aiRow}>
      {item.text ? <Text style={styles.aiText}>{item.text}</Text> : null}
      {item.tools?.length ? (
        <View style={styles.toolRow}>
          {item.tools.map((t) => (
            <View key={t} style={styles.toolChip}>
              <Ionicons name="checkmark-circle" size={11} color="#16A34A" />
              <Text style={styles.toolText}>{t}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {item.plan ? (
        <FlashAIPlanCard plan={item.plan} canSayYes={item.voice} onChange={(next) => onPlanChange(item.id, next)} />
      ) : null}
      {item.courts?.length ? <FlashAICourtCards courts={item.courts} onOpen={onOpenCourt} /> : null}
      {item.locationPicker ? (
        <FlashAILocationPickerCard sport={item.locationPicker.sport} onConfirm={onPickLocation} />
      ) : null}
      {item.logoPicker ? <FlashAILogoPickerCard onSelect={onPickLogo} /> : null}
      {item.courtDetail ? <FlashAICourtDetailCard court={item.courtDetail} onOpen={onOpenCourt} /> : null}
      {item.requirementForm ? (
        <FlashAIRequirementForm
          form={item.requirementForm}
          onPost={(values) => onPostRequirement(item.requirementForm, values)}
          onUpdate={(patch) => onUpdateMessage(item.id, { requirementForm: { ...item.requirementForm, ...patch } })}
        />
      ) : null}
      {item.notificationList ? <FlashAINotificationList list={item.notificationList} {...notificationHandlers} /> : null}
      {item.calendarEvent ? (
        <FlashAICalendarCard event={item.calendarEvent} onAdd={(event) => onAddToCalendar(item.id, event)} />
      ) : null}
      {item.eventList ? (
        <FlashAIEventCards
          list={item.eventList}
          onDetails={eventHandlers.onDetails}
          onAttend={eventHandlers.onAttend}
          onSeeAll={eventHandlers.onSeeAll}
        />
      ) : null}
      {item.eventDetail ? (
        <FlashAIEventDetailCard
          event={item.eventDetail}
          onAttend={eventHandlers.onAttend}
          onAddToCalendar={eventHandlers.onCalendar}
          onOpen={eventHandlers.onOpen}
          onOpenMap={eventHandlers.onMap}
        />
      ) : null}
      {item.eventNotifications ? (
        <FlashAIEventNotificationList
          list={item.eventNotifications}
          onOpen={eventHandlers.onOpenNotification}
          onMarkAllRead={(items) => eventHandlers.onMarkRead(items.map((n) => n.id))}
          onSeeAll={() => eventHandlers.onSection("notifications")}
        />
      ) : null}
      {item.eventInbox ? (
        <FlashAIEventInbox list={item.eventInbox} onOpenThread={eventHandlers.onThread} onSeeAll={() => eventHandlers.onSection("messages")} />
      ) : null}
      {item.eventThread ? (
        <FlashAIEventThread
          thread={item.eventThread}
          onSend={(body) => eventHandlers.onReplyInThread(item.id, item.eventThread.conversation, body)}
          onOpenChat={eventHandlers.onOpenChat}
        />
      ) : null}
      {item.eventSent ? (
        <FlashAIEventSent sent={item.eventSent} onRetry={() => eventHandlers.onRetrySend(item.id, item.eventSent)} onOpenChat={eventHandlers.onOpenChat} />
      ) : null}
      {item.eventCreate ? <FlashAIEventCreateCard prefill={item.eventCreate} onOpen={eventHandlers.onCreate} /> : null}
    </View>
  );
}

export default function FlashAIScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboardInset = useKeyboardInset();
  const { backendUser } = useBackendAuth();
  const userName = firstNameOf(backendUser);
  const localGreeting = useMemo(() => buildGreeting(userName), [userName]);
  const [serverGreeting, setServerGreeting] = useState(null);
  const [greetingReady, setGreetingReady] = useState(false);
  const greeting = serverGreeting || localGreeting;
  const greetingRef = useRef(greeting);
  greetingRef.current = greeting;
  const greetingSpokenRef = useRef(false);
  const recorder = useAudioRecorder(RECORDER_OPTIONS);

  const phase = useFlashAIState((s) => s.phase);
  const live = useFlashAIState((s) => s.live);
  const messages = useFlashAIState((s) => s.messages);
  const [available, setAvailable] = useState(true);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");

  const phaseRef = flashAIRefs.phase;
  const sessionRef = flashAIRefs.session;
  const recordStartRef = useRef(0);
  const autoStopRef = useRef(null);
  const mountedRef = useRef(true);
  const scrollRef = useRef(null);
  const speakRef = useRef(true);
  // Voice mode lets a spoken "yes" confirm normal changes; the server decides if it's on.
  const modeRef = useRef("text");
  const planIdsRef = flashAIRefs.planIds;
  const liveRef = flashAIRefs.live;
  const meterRef = useRef(null);
  const missesRef = useRef(0);
  const speechIdRef = useRef(0);
  const startListeningRef = useRef(() => {});
  const greetedRef = useRef(false);
  const vapiRef = flashAIRefs.vapi;
  const pendingVapiTextRef = flashAIRefs.pendingVapiText;
  const planPollRef = flashAIRefs.planPoll;
  const micCheckRef = flashAIRefs.micCheck;
  const planStatusRef = flashAIRefs.planStatus;

  const setMessages = useCallback((updater) => {
    setFlashAIState((s) => ({ messages: typeof updater === "function" ? updater(s.messages) : updater }));
  }, []);

  const updatePhase = useCallback((next) => {
    phaseRef.current = next;
    setFlashAIState({ phase: next });
  }, [phaseRef]);

  const setLiveMode = useCallback((on) => {
    liveRef.current = on;
    missesRef.current = 0;
    setFlashAIState({ live: on });
  }, [liveRef]);

  const clearMeter = useCallback(() => {
    clearInterval(meterRef.current);
    meterRef.current = null;
  }, []);

  // Invalidates the pending onDone/onStopped of whatever was being spoken.
  const stopSpeech = useCallback(() => {
    speechIdRef.current += 1;
    Speech.stop();
  }, []);

  useEffect(() => {
    speakRef.current = speakReplies;
    if (!speakReplies) Speech.stop();
  }, [speakReplies]);

  useEffect(() => {
    mountedRef.current = true;
    markFlashAIUsed();
    getFlashAIConfigAPI()
      .then((cfg) => {
        modeRef.current = cfg?.voice === true ? "voice" : "text";
        if (mountedRef.current) setAvailable(cfg?.textChat === true);
      })
      .catch(() => {});
    // A Vapi call keeps running after the screen closes; only the Stop button ends it.
    return () => {
      mountedRef.current = false;
      clearTimeout(autoStopRef.current);
      clearInterval(meterRef.current);
      Speech.stop();
      if (vapiRef.current) return;
      if (phaseRef.current === "listening") recorder.stop().catch(() => {});
      liveRef.current = false;
      phaseRef.current = "idle";
      setFlashAIState({ live: false, phase: "idle" });
    };
  }, [recorder]);

  // Personalized opener from the server; the local one is used if it doesn't arrive in time.
  useEffect(() => {
    if (vapiRef.current || getFlashAIState().messages.length) {
      setGreetingReady(true);
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled || !mountedRef.current) return;
      settled = true;
      setGreetingReady(true);
    };
    const timer = setTimeout(finish, GREETING_WAIT_MS);
    getFlashAIGreetingAPI({ userName })
      .then((g) => {
        if (!settled && mountedRef.current && g?.spoken) setServerGreeting(g);
      })
      .catch(() => {})
      .finally(finish);
    return () => clearTimeout(timer);
  }, []);

  const push = useCallback((msg) => {
    setMessages((prev) => [...prev, { id: `${msg.role}_${Date.now()}_${prev.length}`, ...msg }]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  /** Vapi streams one spoken reply as many short "final" chunks; merge consecutive chunks into one message. */
  const pushTranscript = useCallback((role, raw) => {
    const chunk = String(raw || "").trim();
    if (!chunk) return;
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      const canMerge =
        last &&
        last.role === role &&
        last.fromVoice &&
        !last.plan &&
        !last.courts?.length &&
        !last.courtDetail &&
        !last.requirementForm &&
        !last.notificationList &&
        !last.calendarEvent &&
        !last.eventList &&
        !last.eventDetail &&
        !last.eventNotifications &&
        !last.eventInbox &&
        !last.eventThread &&
        !last.eventSent &&
        !last.eventCreate &&
        !last.locationPicker &&
        !last.logoPicker;
      if (canMerge) {
        const joined = `${last.text || ""}${last.text ? " " : ""}${chunk}`;
        return [...prev.slice(0, -1), { ...last, text: joined }];
      }
      return [...prev, { id: `${role}_${Date.now()}_${prev.length}`, role, text: chunk, fromVoice: true }];
    });
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  /** After a reply: keep the conversation going in live mode, otherwise wait for a tap. */
  const afterReply = useCallback(() => {
    if (!mountedRef.current) return;
    if (liveRef.current) startListeningRef.current();
    else updatePhase("idle");
  }, [updatePhase]);

  const speak = useCallback(
    (text) => {
      if (!speakRef.current || !text) {
        afterReply();
        return;
      }
      stopSpeech();
      const id = speechIdRef.current;
      updatePhase("speaking");
      const done = () => {
        if (id === speechIdRef.current && phaseRef.current === "speaking") afterReply();
      };
      Speech.speak(text, { rate: 1.0, pitch: 1.0, onDone: done, onStopped: done, onError: done });
    },
    [afterReply, stopSpeech, updatePhase],
  );

  const showCourts = useCallback(
    async (sport = null) => {
      try {
        const { courts, located, granted } = await loadNearbyCourts({ sport });
        if (!courts.length) {
          push({ role: "assistant", text: "I couldn't find any bookable courts right now." });
          return;
        }
        const lead = located
          ? "Here are the courts closest to you. Tap one to see slots."
          : granted
            ? "I couldn't get your location, so here are courts you can book."
            : "Allow location access to sort by distance. Here are courts you can book.";
        push({ role: "assistant", text: lead, courts });
        flashAIRefs.shownCourts.current = courts;
        const sid = sessionRef.current;
        if (sid) shareFlashAICourtsAPI(sid, summarizeCourtsForAI(courts)).catch(() => {});
      } catch {
        push({ role: "assistant", text: "I couldn't load courts right now. Please try again." });
      }
    },
    [push, sessionRef],
  );

  /** Shows the card for one court the user picked: by id (text chat) or from their words (voice tool call). */
  const showCourtDetail = useCallback(
    ({ courtId = null, query = null } = {}) => {
      const courts = flashAIRefs.shownCourts.current || [];
      const court = courtId ? courts.find((c) => String(c.id) === String(courtId)) : matchShownCourt(query, courts);
      if (court) push({ role: "assistant", text: "", courtDetail: court });
    },
    [push],
  );

  const updateMessage = useCallback(
    (messageId, patch) => setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, ...patch } : m))),
    [setMessages],
  );

  const postRequirement = useCallback(
    (form, { playersNeeded, note, makePublic }) =>
      postTeamRequirement({
        teamId: form.teamId || getLastScreen().params?.teamId || "",
        playersNeeded,
        note,
        makePublic,
      }),
    [],
  );

  const openCourt = useCallback(
    (venue) => {
      const id = venue?.id != null ? String(venue.id) : "";
      let venueData = "";
      try {
        venueData = JSON.stringify(venue);
      } catch {}
      router.push({ pathname: "/courts", params: { ...(id ? { venueId: id } : {}), ...(venueData ? { venueData } : {}) } });
    },
    [router],
  );

  /**
   * Team data that lives on this device (Bill tab, Retired list, privacy, requirement posts).
   * `a` is the tool's action payload (text chat) or its arguments (voice tool call).
   */
  const runTeamAction = useCallback(
    async (type, a = {}) => {
      const teamId = a.teamId || getLastScreen().params?.teamId || "";
      const myUserId = String(backendUser?._id || backendUser?.id || "");
      try {
        let result = null;
        if (type === "add_team_expense") {
          await saveTeamExpense({ teamId, title: a.title, amount: a.amount, category: a.category, myUserId });
        } else if (type === "retire_player") {
          result = await retireTeamPlayer({
            teamId,
            playerId: a.playerId,
            name: a.name,
            note: a.note,
            retiredBy: firstNameOf(backendUser) || "",
          });
        } else if (type === "set_team_visibility") {
          result = await setTeamVisibility({ teamId, visibility: a.visibility });
        } else if (type === "post_team_requirement") {
          // Shown as an editable form; it posts only when the user taps Post to Feed.
          push({
            role: "assistant",
            text: "",
            requirementForm: {
              teamId,
              teamName: a.teamName || null,
              playersNeeded: Math.min(50, Math.max(1, parseInt(a.playersNeeded, 10) || 1)),
              note: typeof a.note === "string" ? a.note : "",
              status: "editing",
            },
          });
        }
        if (result && !result.ok) push({ role: "assistant", text: result.message });
      } catch (err) {
        push({ role: "assistant", text: err?.message ? `That didn't work: ${err.message}` : "That didn't work. Please try again." });
      }
    },
    [backendUser, push],
  );

  /** Keeps the session's digest in step after a change, so the next "delete the first one" is accurate. */
  const syncNotificationsToSession = useCallback(() => {
    const sid = sessionRef.current;
    if (!sid) return;
    shareFlashAINotificationsAPI(sid, toNotificationDigest(flashAIRefs.notifications.current)).catch(() => {});
  }, [sessionRef]);

  /** Re-renders every notification card from the local items (read state, deletions). */
  const refreshNotificationCards = useCallback(() => {
    const current = new Map((flashAIRefs.notifications.current || []).map((n) => [n.id, n]));
    const unreadTotal = (flashAIRefs.notifications.current || []).filter((n) => !n.isRead).length;
    setMessages((prev) =>
      prev.map((m) => {
        if (!m.notificationList) return m;
        const items = m.notificationList.items.map((n) => current.get(n.id)).filter(Boolean);
        const cleared = items.length < m.notificationList.items.length || m.notificationList.cleared;
        return { ...m, notificationList: { ...m.notificationList, items, unreadTotal, cleared } };
      }),
    );
  }, [setMessages]);

  const showNotificationList = useCallback(
    (items) => {
      markNotificationsUsed();
      const unreadTotal = (flashAIRefs.notifications.current || []).filter((n) => !n.isRead).length;
      push({ role: "assistant", text: "", notificationList: { items, unreadTotal } });
    },
    [push],
  );

  const updateNotifications = useCallback(
    async (operation, targets) => {
      markNotificationsUsed();
      try {
        const changed = await applyNotificationUpdate(backendUser, operation, targets);
        if (!changed) return;
        refreshNotificationCards();
        syncNotificationsToSession();
      } catch {
        push({ role: "assistant", text: "I couldn't update those notifications. Please try again." });
      }
    },
    [backendUser, push, refreshNotificationCards, syncNotificationsToSession],
  );

  const openNotification = useCallback(
    async (item) => {
      if (!item) return;
      markNotificationsUsed();
      try {
        await openNotificationItem(router, backendUser, item);
        refreshNotificationCards();
        syncNotificationsToSession();
      } catch (err) {
        push({ role: "assistant", text: err?.message || "I couldn't open that notification." });
      }
    },
    [backendUser, push, refreshNotificationCards, router, syncNotificationsToSession],
  );

  const notificationHandlers = useMemo(
    () => ({
      onOpen: openNotification,
      onMarkRead: (items) => updateNotifications("mark_read", items),
      onDelete: (items) => updateNotifications("delete", items),
      onSeeAll: () => router.push({ pathname: "/notifications", params: { backTo: "/flash-ai" } }),
    }),
    [openNotification, router, updateNotifications],
  );

  /** Shows the event card and opens Google Calendar pre-filled (after Flash has a moment to say "tap Save"). */
  const addToCalendar = useCallback(
    (event) => {
      const e = normalizeCalendarEvent(event);
      if (!e) {
        push({ role: "assistant", text: "I couldn't read that event's time, so I didn't add it." });
        return;
      }
      const id = `assistant_cal_${Date.now()}`;
      setMessages((prev) => [...prev, { id, role: "assistant", text: "", calendarEvent: { ...e, opened: false } }]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
      setTimeout(async () => {
        const opened = await openInGoogleCalendar(e);
        if (opened) updateMessage(id, { calendarEvent: { ...e, opened: true } });
        else push({ role: "assistant", text: "I couldn't open Google Calendar. Tap the button on the card to try again." });
      }, 1200);
    },
    [push, setMessages, updateMessage],
  );

  const reopenCalendar = useCallback(
    async (messageId, event) => {
      if (await openInGoogleCalendar(event)) updateMessage(messageId, { calendarEvent: { ...event, opened: true } });
    },
    [updateMessage],
  );

  /* ── Events: cards, details, RSVP, event notifications and event messages ── */

  const myUserId = String(backendUser?.userId || backendUser?._id || backendUser?.id || "");

  /** Updates an event in every card that shows it (list cards and detail cards). */
  const patchEventEverywhere = useCallback(
    (eventId, patch) =>
      setMessages((prev) =>
        prev.map((m) => {
          let next = m;
          if (m.eventList?.events?.some((e) => e.id === eventId)) {
            next = { ...next, eventList: { ...m.eventList, events: m.eventList.events.map((e) => (e.id === eventId ? { ...e, ...patch } : e)) } };
          }
          if (m.eventDetail?.id === eventId) next = { ...next, eventDetail: { ...m.eventDetail, ...patch } };
          return next;
        }),
      ),
    [setMessages],
  );

  /** Shows an event's detail card; replaces the last card if it's the same event (no duplicates). */
  const pushEventDetail = useCallback(
    (event) => {
      if (!event?.id) return null;
      const last = getFlashAIState().messages.slice(-1)[0];
      if (last?.eventDetail?.id === event.id) {
        updateMessage(last.id, { eventDetail: { ...last.eventDetail, ...event } });
        return last.id;
      }
      const id = `assistant_evd_${Date.now()}`;
      setMessages((prev) => [...prev, { id, role: "assistant", text: "", eventDetail: event }]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
      return id;
    },
    [setMessages, updateMessage],
  );

  /** Tapping Details on a card: show it at once, then fill in the full event. */
  const openEventDetails = useCallback(
    async (event) => {
      Haptics.selectionAsync().catch(() => {});
      const id = pushEventDetail(event);
      try {
        const full = await loadEventCard(event.id, myUserId);
        if (full && id) {
          const keep = { distanceKm: full.distanceKm ?? event.distanceKm, attendState: event.attendState, attendAlready: event.attendAlready };
          updateMessage(id, { eventDetail: { ...full, ...keep, joined: full.joined || event.joined } });
        }
      } catch {}
    },
    [myUserId, pushEventDetail, updateMessage],
  );

  /** RSVPs exactly like the Attend button on the Events screen, then shows the outcome on the card. */
  const attendFromChat = useCallback(
    async (event, { showCard = false } = {}) => {
      if (!event?.id || event.attendState === "joining") return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (showCard) pushEventDetail({ ...event, attendState: "joining" });
      patchEventEverywhere(event.id, { attendState: "joining" });
      const res = await rsvpEvent(event.id, backendUser);
      if (res.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const added = res.already ? 0 : 1;
        patchEventEverywhere(event.id, {
          attendState: "joined",
          attendAlready: Boolean(res.already),
          joined: true,
          going: (Number(event.going) || 0) + added,
          spotsLeft: event.spotsLeft != null ? Math.max(0, event.spotsLeft - added) : event.spotsLeft,
        });
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        patchEventEverywhere(event.id, { attendState: "error", attendMessage: res.message });
      }
    },
    [backendUser, patchEventEverywhere, pushEventDetail],
  );

  const openEventPage = useCallback((event) => {
    const id = event?.id || event?.eventId;
    if (id) router.push(`/events/${id}`);
  }, [router]);

  const openEventsSection = useCallback(
    (section) => router.push({ pathname: "/events", params: section ? { section } : {} }),
    [router],
  );

  const openEventChat = useCallback(
    (conv) => {
      if (!conv?.id) return;
      router.push({
        pathname: "/events",
        params: { conversationId: String(conv.id), conversationName: conv.name || "", ...(conv.avatar ? { conversationAvatar: conv.avatar } : {}) },
      });
    },
    [router],
  );

  const openMap = useCallback((address) => {
    if (!address) return;
    const q = encodeURIComponent(address);
    const url = Platform.OS === "ios" ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
    Linking.openURL(url).catch(() => {});
  }, []);

  const markEventNotificationsAsRead = useCallback(
    async (ids = []) => {
      const all = !ids.length;
      const wanted = new Set(ids);
      const apply = (read) =>
        setMessages((prev) =>
          prev.map((m) => {
            if (!m.eventNotifications) return m;
            const items = m.eventNotifications.items.map((n) => (all || wanted.has(n.id) ? { ...n, read } : n));
            const changed = items.filter((n, i) => n.read !== m.eventNotifications.items[i].read).length;
            const unread = Math.max(0, (m.eventNotifications.unread || 0) + (read ? -changed : changed));
            return { ...m, eventNotifications: { ...m.eventNotifications, items, unread: all && read ? 0 : unread } };
          }),
        );
      apply(true);
      try {
        await markEventNotificationsRead(ids);
      } catch {
        apply(false);
        push({ role: "assistant", text: "I couldn't mark those as read. Please try again." });
      }
    },
    [push, setMessages],
  );

  const openEventNotification = useCallback(
    (item) => {
      if (!item?.eventId) return;
      if (!item.read) markEventNotificationsAsRead([item.id]);
      router.push(`/events/${item.eventId}`);
    },
    [markEventNotificationsAsRead, router],
  );

  const toThreadMessages = useCallback(
    (list = []) =>
      list.slice(-12).map((m) => ({
        id: String(m.id || m._id || ""),
        mine: String(m.senderId) === myUserId,
        senderName: m.senderName || null,
        body: String(m.body || ""),
        createdAt: m.createdAt || null,
      })),
    [myUserId],
  );

  /** Tapping a conversation in the inbox card: read it here. */
  const openEventThread = useCallback(
    async (conv) => {
      if (!conv?.id) return;
      const id = `assistant_evt_${Date.now()}`;
      const conversation = { id: conv.id, name: conv.name, avatar: conv.avatar || null };
      setMessages((prev) => [...prev, { id, role: "assistant", text: "", eventThread: { conversation, messages: [], loading: true } }]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
      try {
        const res = await getDmMessagesAPI(conv.id, { limit: 12 });
        updateMessage(id, { eventThread: { conversation, messages: toThreadMessages(res?.messages || []) } });
      } catch {
        updateMessage(id, { eventThread: { conversation, messages: [] } });
        push({ role: "assistant", text: `I couldn't load your chat with ${conv.name || "them"}.` });
      }
    },
    [push, setMessages, toThreadMessages, updateMessage],
  );

  const updateThread = useCallback(
    (messageId, fn) =>
      setMessages((prev) => prev.map((m) => (m.id === messageId && m.eventThread ? { ...m, eventThread: fn(m.eventThread) } : m))),
    [setMessages],
  );

  /** Reply typed into a thread card. */
  const replyInThread = useCallback(
    async (messageId, conversation, body) => {
      const tempId = `local_${Date.now()}`;
      updateThread(messageId, (t) => ({ ...t, messages: [...t.messages, { id: tempId, mine: true, body, createdAt: new Date().toISOString(), status: "sending" }] }));
      try {
        const sent = await sendEventMessage(conversation.id, body, backendUser);
        updateThread(messageId, (t) => ({
          ...t,
          messages: t.messages.map((m) => (m.id === tempId ? { ...m, id: String(sent?.id || tempId), status: undefined, createdAt: sent?.createdAt || m.createdAt } : m)),
        }));
      } catch {
        updateThread(messageId, (t) => ({ ...t, messages: t.messages.map((m) => (m.id === tempId ? { ...m, status: "failed" } : m)) }));
      }
    },
    [backendUser, updateThread],
  );

  /** A reply Flash sends because the user asked ("reply to Priya saying…"). */
  const sendReplyFromAction = useCallback(
    async (messageId, sent) => {
      updateMessage(messageId, { eventSent: { ...sent, status: "sending", error: null } });
      try {
        await sendEventMessage(sent.conversationId, sent.body, backendUser);
        updateMessage(messageId, { eventSent: { ...sent, status: "sent", error: null } });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (err) {
        updateMessage(messageId, { eventSent: { ...sent, status: "failed", error: err?.response?.data?.message || "Message not sent." } });
      }
    },
    [backendUser, updateMessage],
  );

  const handleEventAction = useCallback(
    (a) => {
      if (!a?.type) return;
      if (a.type === "show_events" && a.events?.length) {
        push({ role: "assistant", text: "", eventList: { heading: a.heading, mood: a.mood, located: a.located, events: a.events } });
      } else if (a.type === "show_event_detail") {
        pushEventDetail(a.event);
      } else if (a.type === "attend_event") {
        attendFromChat(a.event?.id ? a.event : { id: a.eventId, title: a.title }, { showCard: true });
      } else if (a.type === "open_event") {
        setTimeout(() => openEventPage(a), 900);
      } else if (a.type === "show_event_notifications") {
        push({ role: "assistant", text: "", eventNotifications: { unread: a.unread || 0, items: a.items || [] } });
      } else if (a.type === "mark_event_notifications_read") {
        markEventNotificationsAsRead(Array.isArray(a.ids) ? a.ids : []);
      } else if (a.type === "show_event_messages") {
        push({ role: "assistant", text: "", eventInbox: { unread: a.unread || 0, conversations: a.conversations || [] } });
      } else if (a.type === "show_event_thread" && a.conversation?.id) {
        push({ role: "assistant", text: "", eventThread: { conversation: a.conversation, messages: a.messages || [] } });
      } else if (a.type === "send_event_message" && a.conversationId && a.body) {
        const id = `assistant_evs_${Date.now()}`;
        const sent = { conversationId: a.conversationId, name: a.name || "them", avatar: a.avatar || null, body: a.body };
        setMessages((prev) => [...prev, { id, role: "assistant", text: "", eventSent: { ...sent, status: "sending" } }]);
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
        sendReplyFromAction(id, sent);
      } else if (a.type === "event_create_link") {
        push({ role: "assistant", text: "", eventCreate: a.prefill || {} });
      }
    },
    [attendFromChat, markEventNotificationsAsRead, openEventPage, push, pushEventDetail, sendReplyFromAction, setMessages],
  );
  const handleEventActionRef = useRef(handleEventAction);
  handleEventActionRef.current = handleEventAction;

  const eventHandlers = useMemo(
    () => ({
      onDetails: openEventDetails,
      onAttend: (event) => attendFromChat(event),
      onCalendar: (event) =>
        addToCalendar({ title: event.title, startsAt: event.startsAt, location: event.location, details: event.description }),
      onOpen: openEventPage,
      onMap: openMap,
      onSeeAll: () => openEventsSection("explore"),
      onSection: openEventsSection,
      onOpenNotification: openEventNotification,
      onMarkRead: markEventNotificationsAsRead,
      onThread: openEventThread,
      onReplyInThread: replyInThread,
      onOpenChat: openEventChat,
      onRetrySend: sendReplyFromAction,
      onCreate: (prefill) => router.push({ pathname: "/events", params: createEventParams(prefill) }),
    }),
    [
      addToCalendar,
      attendFromChat,
      markEventNotificationsAsRead,
      openEventChat,
      openEventDetails,
      openEventNotification,
      openEventPage,
      openEventThread,
      openEventsSection,
      openMap,
      replyInThread,
      router,
      sendReplyFromAction,
    ],
  );

  /** Event cards from tools run during a voice call (the call only tells the app the arguments). */
  const pullQueuedActions = useCallback(async () => {
    const sid = sessionRef.current;
    if (!sid || flashAIRefs.actionPulling.current) return;
    if (flashAIRefs.actionCursor.current.sid !== sid) flashAIRefs.actionCursor.current = { sid, seq: 0 };
    flashAIRefs.actionPulling.current = true;
    try {
      const { actions } = await getFlashAIQueuedActionsAPI(sid, flashAIRefs.actionCursor.current.seq);
      if (sessionRef.current !== sid) return;
      const fresh = (actions || []).filter((i) => i.seq > flashAIRefs.actionCursor.current.seq);
      if (!fresh.length) return;
      flashAIRefs.actionCursor.current = { sid, seq: Math.max(...fresh.map((i) => i.seq)) };
      for (const item of fresh) {
        if (EVENT_ACTIONS.has(item.action?.type)) handleEventActionRef.current(item.action);
      }
    } catch {
    } finally {
      flashAIRefs.actionPulling.current = false;
    }
  }, [sessionRef]);

  /** Courts & team pickers render in the chat; other actions (navigate) go through the allowlisted runner. */
  const handleActions = useCallback(
    (actions) => {
      const list = Array.isArray(actions) ? actions : [];
      const courts = list.find((a) => a?.type === "show_courts");
      if (courts) showCourts(typeof courts.sport === "string" ? courts.sport : null);
      const loc = list.find((a) => a?.type === "pick_location");
      if (loc) push({ role: "assistant", text: "Pick your booked court or type a location below:", locationPicker: { sport: loc.sport || null } });
      if (list.some((a) => a?.type === "pick_logo")) {
        push({ role: "assistant", text: "Choose a logo for your team (or tap Skip):", logoPicker: true });
      }
      for (const a of list) {
        if (TEAM_ACTIONS.has(a?.type)) runTeamAction(a.type, a);
        if (a?.type === "show_court_detail") showCourtDetail({ courtId: a.courtId });
        if (a?.type === "show_notifications") showNotificationList(resolveNotificationTargets({ ids: a.ids }).sort((x, y) => a.ids.indexOf(x.id) - a.ids.indexOf(y.id)));
        if (a?.type === "update_notifications") updateNotifications(a.operation, resolveNotificationTargets({ ids: a.ids }));
        if (a?.type === "open_notification") openNotification(resolveNotificationTargets({ ids: [a.id] })[0]);
        if (a?.type === "add_to_calendar") addToCalendar(a);
        if (EVENT_ACTIONS.has(a?.type)) handleEventAction(a);
      }
      const rest = list.filter((a) => !LOCAL_ACTIONS.has(a?.type) && !TEAM_ACTIONS.has(a?.type) && !EVENT_ACTIONS.has(a?.type));
      if (rest.length) setTimeout(() => runFlashAIActions(rest, router), 900);
    },
    [addToCalendar, handleEventAction, openNotification, push, router, runTeamAction, showCourtDetail, showCourts, showNotificationList, updateNotifications],
  );

  const ask = useCallback(
    async (text) => {
      const message = String(text || "").trim();
      if (!message || phaseRef.current === "thinking") return;
      stopSpeech();
      push({ role: "user", text: message });
      updatePhase("thinking");
      try {
        const screen = getLastScreen();
        // "Near me" / events / courts: take a live fix (asking for permission if needed); otherwise reuse one quietly.
        const [notifications, location] = await Promise.all([
          wantsNotifications(message) ? loadNotificationDigest(backendUser).catch(() => null) : null,
          (wantsLocation(message) ? getLiveLocation({ prompt: true }).then((r) => r.coords) : locationHint()).catch(() => null),
        ]);
        const res = await sendFlashAIMessageAPI({
          message,
          sessionId: sessionRef.current,
          pathname: screen.pathname || "/flash-ai",
          params: screen.params,
          mode: modeRef.current,
          userName,
          notifications,
          location,
        });
        if ((res?.toolCalls || []).some((c) => NOTIFICATION_TOOLS.has(c.tool))) markNotificationsUsed();
        if (res?.plan?.refresh?.length && res.plan.status !== "pending") emitAIRefresh(res.plan.refresh);
        if (!mountedRef.current) return;
        if (res?.sessionId) sessionRef.current = res.sessionId;
        const reply = res?.reply || "Sorry, I couldn't understand that. Please try again.";
        const tools = [
          ...new Set((res?.toolCalls || []).filter((c) => c.ok && TOOL_LABELS[c.tool]).map((c) => TOOL_LABELS[c.tool])),
        ];
        // A spoken "yes" returns the same plan again: update its existing card instead of adding a second one.
        const plan = res?.plan || null;
        const shown = plan && planIdsRef.current.has(plan.planId);
        if (shown) setMessages((prev) => prev.map((m) => (m.plan?.planId === plan.planId ? { ...m, plan } : m)));
        else if (plan) planIdsRef.current.add(plan.planId);
        push({ role: "assistant", text: reply, tools, plan: shown ? null : plan, voice: res?.mode === "voice" });
        speak(reply);
        if (res?.actions?.length) handleActions(res.actions);
      } catch (err) {
        if (!mountedRef.current) return;
        setLiveMode(false);
        push({ role: "assistant", text: flashAIErrorMessage(err) });
        updatePhase("idle");
      }
    },
    [backendUser, handleActions, push, setLiveMode, speak, stopSpeech, updatePhase, userName],
  );

  // Starter prompt from a shortcut (e.g. the tab-bar nudge chips): ask it once per tap.
  const { prompt: promptParam, t: promptNonce } = useLocalSearchParams();
  const askRef = useRef(ask);
  askRef.current = ask;
  const handledPromptRef = useRef("");
  useEffect(() => {
    const p = typeof promptParam === "string" ? promptParam.trim().slice(0, 200) : "";
    const key = `${p}|${promptNonce || ""}`;
    if (!p || handledPromptRef.current === key) return;
    handledPromptRef.current = key;
    setTimeout(() => {
      if (mountedRef.current) askRef.current(p);
    }, 400);
  }, [promptParam, promptNonce]);

  const updatePlan = useCallback((messageId, plan) => {
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, plan } : m)));
  }, []);

  const stopRecorder = useCallback(async () => {
    clearTimeout(autoStopRef.current);
    clearMeter();
    let uri = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
    } catch {
      uri = null;
    }
    // Leave record mode so replies play through the speaker, not the earpiece.
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    return uri;
  }, [clearMeter, recorder]);

  const syncVapiPlan = useCallback(async () => {
    const sid = sessionRef.current;
    if (!sid) return;
    let plan;
    try {
      plan = await getFlashAISessionPlanAPI(sid);
    } catch {
      return;
    }
    if (!plan) return;
    const prevStatus = planStatusRef.current.get(plan.planId);
    if (prevStatus === plan.status) return;
    planStatusRef.current.set(plan.planId, plan.status);
    if (plan.status !== "pending" && plan.refresh?.length) emitAIRefresh(plan.refresh);
    if (planIdsRef.current.has(plan.planId)) {
      setMessages((prev) => prev.map((m) => (m.plan?.planId === plan.planId ? { ...m, plan } : m)));
    } else if (plan.status === "pending") {
      planIdsRef.current.add(plan.planId);
      push({ role: "assistant", text: "Here's what I'll do. Just say yes, or tap Confirm.", plan, voice: true });
    }
  }, [push]);

  const stopVapi = useCallback(() => {
    // Catch a confirmation that finished as the call ended.
    if (stopFlashAICall()) {
      setTimeout(() => {
        syncVapiPlan();
        pullQueuedActions();
      }, 1500);
    }
  }, [pullQueuedActions, syncVapiPlan]);

  /** Ends a live conversation (Vapi or built-in) without sending what's being recorded. */
  const endConversation = useCallback(async () => {
    setLiveMode(false);
    stopSpeech();
    if (vapiRef.current) {
      stopVapi();
      updatePhase("idle");
      return;
    }
    if (phaseRef.current === "listening") {
      updatePhase("idle");
      await stopRecorder();
    } else if (phaseRef.current === "speaking") {
      updatePhase("idle");
    }
  }, [setLiveMode, stopRecorder, stopSpeech, stopVapi, updatePhase]);

  const stopListening = useCallback(async () => {
    if (phaseRef.current !== "listening") return;
    updatePhase("thinking");
    const uri = await stopRecorder();

    if (!uri || Date.now() - recordStartRef.current < MIN_RECORDING_MS) {
      if (liveRef.current && uri) {
        startListeningRef.current();
        return;
      }
      setLiveMode(false);
      push({ role: "assistant", text: "Tap the mic, ask your question, then tap again to send." });
      updatePhase("idle");
      return;
    }

    try {
      const text = await transcribeFlashAIAudioAPI(uri);
      if (!mountedRef.current) return;
      if (!text) {
        // Background noise in live mode: listen again quietly a couple of times before giving up.
        if (liveRef.current && missesRef.current < MAX_MISSES) {
          missesRef.current += 1;
          startListeningRef.current();
          return;
        }
        setLiveMode(false);
        push({ role: "assistant", text: "I didn't catch that. Could you say it again?" });
        updatePhase("idle");
        return;
      }
      missesRef.current = 0;
      updatePhase("idle");
      await ask(text);
    } catch (err) {
      if (!mountedRef.current) return;
      setLiveMode(false);
      push({ role: "assistant", text: flashAIErrorMessage(err) });
      updatePhase("idle");
    }
  }, [ask, push, setLiveMode, stopRecorder, updatePhase]);

  /**
   * Watches the input level: once the user has spoken, a pause of SILENCE_MS sends the turn.
   * Devices that don't report levels fall back to tap-to-send.
   */
  const watchForPause = useCallback(() => {
    clearMeter();
    const started = Date.now();
    let heard = false;
    let lastLoud = started;
    let levelsSeen = false;
    meterRef.current = setInterval(() => {
      if (phaseRef.current !== "listening") return;
      const now = Date.now();
      const level = recorder.getStatus?.()?.metering;
      if (typeof level !== "number" || !Number.isFinite(level)) {
        if (!levelsSeen && now - started > NO_METERING_MS) {
          clearMeter();
          setLiveMode(false);
        }
        return;
      }
      levelsSeen = true;
      if (level > SPEECH_DB) {
        heard = true;
        lastLoud = now;
      }
      if (heard && now - lastLoud > SILENCE_MS) stopListening();
      else if (!heard && now - started > NO_SPEECH_MS) endConversation();
    }, METER_INTERVAL_MS);
  }, [clearMeter, endConversation, recorder, setLiveMode, stopListening]);

  const startListening = useCallback(async () => {
    stopSpeech();
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setLiveMode(false);
        updatePhase("idle");
        push({ role: "assistant", text: "Please allow microphone access in Settings to talk to Flash AI. You can also type instead." });
        return;
      }
      if (!mountedRef.current) return;
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      recordStartRef.current = Date.now();
      updatePhase("listening");
      autoStopRef.current = setTimeout(() => { stopListening(); }, MAX_RECORDING_MS);
      if (liveRef.current) watchForPause();
    } catch {
      setLiveMode(false);
      push({ role: "assistant", text: "I couldn't start the microphone. You can type your question instead." });
      updatePhase("idle");
    }
  }, [push, recorder, setLiveMode, stopListening, stopSpeech, updatePhase, watchForPause]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(t);
  }, [keyboardInset, typing]);

  const startVapiCall = useCallback(async (initialText = null) => {
    stopSpeech();
    setLiveMode(true);
    updatePhase("thinking");
    if (initialText) {
      pendingVapiTextRef.current = initialText;
      push({ role: "user", text: initialText });
    } else {
      pendingVapiTextRef.current = null;
    }
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setLiveMode(false);
        updatePhase("idle");
        push({ role: "assistant", text: "Please allow microphone access in Settings to talk to Flash AI." });
        return;
      }
      // Release the push-to-talk recorder (if it's still open) and make sure the audio session can record for the call.
      try {
        if (recorder.isRecording) await recorder.stop();
      } catch {}
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      }).catch(() => {});
      let bindNonce = null;
      let variableValues = null;
      try {
        const screen = getLastScreen();
        // Cached feed only, so the call starts fast; a fresh copy is shared once the call is set up.
        const [notifications, location] = await Promise.all([
          loadNotificationDigest(backendUser, { allowNetwork: false }).catch(() => null),
          locationHint().catch(() => null),
        ]);
        const bound = await bindFlashAIVapiAPI({
          pathname: screen.pathname || "/flash-ai",
          params: screen.params,
          userName,
          notifications,
          location,
        });
        if (bound?.sessionId) sessionRef.current = bound.sessionId;
        const sid = bound?.sessionId;
        if (sid) {
          flashAIRefs.actionCursor.current = { sid, seq: 0 };
          loadNotificationDigest(backendUser)
            .then((digest) => digest && sessionRef.current === sid && shareFlashAINotificationsAPI(sid, digest))
            .catch(() => {});
          // Give the call a live fix for "near me" (only if location is already allowed; no prompt mid-call).
          getLiveLocation({ prompt: false })
            .then(({ coords }) => {
              if (coords && sessionRef.current === sid) {
                const s = getLastScreen();
                updateFlashAIContextAPI(sid, { pathname: s.pathname || "/flash-ai", params: s.params, location: coords }).catch(() => {});
              }
            })
            .catch(() => {});
        }
        bindNonce = bound?.bindNonce || null;
        variableValues = bound?.variableValues || null;
      } catch {
        // Allow local voice testing without a webhook / bind session.
      }

      const client = createVapiClient();
      if (!client) throw new Error("Vapi unavailable");
      vapiRef.current = client;

      // Handlers keep working after the screen closes: they only touch the shared Flash AI state.
      client.on("call-start", () => {
        if (vapiRef.current !== client) return;
        updatePhase("listening");
        // Unmute explicitly in case the SDK or a previous call left the microphone off.
        try { client.setMuted(false); } catch {}
        clearInterval(planPollRef.current);
        planPollRef.current = setInterval(() => {
          syncVapiPlan();
          pullQueuedActions();
        }, 2500);
        const queued = pendingVapiTextRef.current;
        if (queued) {
          pendingVapiTextRef.current = null;
          try {
            client.send({ type: "add-message", message: { role: "user", content: queued } });
          } catch {}
        }
      });
      client.on("speech-start", () => {
        if (vapiRef.current === client) updatePhase("speaking");
      });
      client.on("speech-end", () => {
        if (vapiRef.current === client) updatePhase("listening");
      });
      client.on("message", (msg) => {
        if (vapiRef.current !== client) return;
        if (msg?.type === "transcript" && msg?.transcriptType === "final" && msg?.transcript) {
          pushTranscript(msg.role === "user" ? "user" : "assistant", msg.transcript);
          return;
        }
        if (msg?.type === "tool-calls") {
          const calls = Array.isArray(msg.toolCallList)
            ? msg.toolCallList
            : (msg.toolWithToolCallList || []).map((t) => t?.toolCall).filter(Boolean);
          for (const c of calls) {
            const name = c?.function?.name || c?.name;
            let args = c?.function?.arguments ?? c?.arguments ?? {};
            if (typeof args === "string") {
              try { args = JSON.parse(args); } catch { args = {}; }
            }
            if (name === "show_nearby_courts") {
              showCourts(typeof args?.sport === "string" ? args.sport : null);
            } else if (name === "show_court_details") {
              showCourtDetail({ query: typeof args?.court === "string" ? args.court : "" });
            } else if (name === "show_team_location_picker") {
              push({ role: "assistant", text: "Pick your booked court or type a location below:", locationPicker: { sport: args?.sport || null } });
            } else if (name === "show_team_logo_picker") {
              push({ role: "assistant", text: "Choose a logo for your team (or tap Skip):", logoPicker: true });
            } else if (TEAM_ACTIONS.has(name)) {
              runTeamAction(name, args || {});
            } else if (name === "get_notifications") {
              const items = rankNotifications(flashAIRefs.notifications.current || [], { filter: args?.filter || "important", limit: args?.limit || 3 });
              if (items.length) showNotificationList(items);
            } else if (name === "update_notifications") {
              if (args?.operation === "mark_read" || args?.operation === "delete") {
                updateNotifications(args.operation, resolveNotificationTargets({ refs: args.refs, scope: args.scope }));
              }
            } else if (name === "open_notification") {
              openNotification(resolveNotificationTargets({ refs: [args?.ref] })[0]);
            } else if (name === "add_to_calendar") {
              addToCalendar(args || {});
            } else if (EVENT_TOOLS.has(name)) {
              // The server runs these and queues their cards; fetch them as soon as they're ready.
              [700, 1600, 3200, 6000].forEach((ms) => setTimeout(() => { pullQueuedActions(); }, ms));
              if (name === "find_events" && !cachedLocation()) {
                getLiveLocation({ prompt: true })
                  .then(({ coords }) => {
                    const sid = sessionRef.current;
                    if (coords && sid) {
                      const s = getLastScreen();
                      updateFlashAIContextAPI(sid, { pathname: s.pathname || "/flash-ai", params: s.params, location: coords }).catch(() => {});
                    }
                  })
                  .catch(() => {});
              }
            }
          }
        }
      });
      client.on("call-end", () => {
        if (vapiRef.current !== client) return;
        stopVapi();
      });
      client.on("error", () => {
        if (vapiRef.current !== client) return;
        stopVapi();
        push({ role: "assistant", text: "Voice call disconnected. Tap the mic to try again." });
      });

      const overrides = {};
      if (bindNonce) overrides.metadata = { bindNonce };
      if (variableValues) overrides.variableValues = variableValues;
      if (initialText) {
        overrides.firstMessageMode = "assistant-waits-for-user";
      } else {
        const fresh = !greetingSpokenRef.current && getFlashAIState().messages.length === 0;
        overrides.firstMessage = fresh ? greetingRef.current.spoken : pickOne(LISTENING_LINES);
        greetingSpokenRef.current = true;
      }
      await client.start(getVapiAssistantId(), overrides);

      // Make sure the phone's microphone is actually sending. If it isn't, say so instead of waiting in silence.
      micCheckRef.current = setTimeout(() => {
        if (vapiRef.current !== client) return;
        const mic = micStatus(client);
        console.log("[flash-ai] mic check", JSON.stringify(mic));
        if (!mic.sending) {
          push({
            role: "assistant",
            text: "I can't hear your microphone. Check that PlayFlash has microphone permission in your phone settings, then tap the mic again.",
          });
        }
      }, 4000);
    } catch (err) {
      stopVapi();
      setLiveMode(false);
      push({ role: "assistant", text: flashAIErrorMessage(err) });
      updatePhase("idle");
    }
  }, [
    addToCalendar,
    backendUser,
    openNotification,
    pullQueuedActions,
    push,
    pushTranscript,
    runTeamAction,
    setLiveMode,
    showCourtDetail,
    showCourts,
    showNotificationList,
    stopSpeech,
    stopVapi,
    syncVapiPlan,
    updateNotifications,
    updatePhase,
    userName,
  ]);

  /** Tap once to start a live conversation, tap again to end it. */
  const onMicPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const current = phaseRef.current;
    if (liveRef.current || vapiRef.current) endConversation();
    else if (current === "listening") stopListening();
    else if (current === "idle" || current === "speaking") {
      if (isVapiAvailable()) {
        startVapiCall();
      } else {
        setLiveMode(true);
        startListening();
      }
    }
  }, [endConversation, setLiveMode, startListening, startVapiCall, stopListening]);

  const newChat = useCallback(() => {
    endConversation();
    const sid = sessionRef.current;
    if (sid) endFlashAISessionAPI(sid).catch(() => {});
    resetFlashAIConversation();
    updatePhase("idle");
  }, [endConversation, updatePhase]);

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, [router]);

  const sendTextToAI = useCallback(
    (text) => {
      if (vapiRef.current) {
        push({ role: "user", text });
        try {
          vapiRef.current.send({ type: "add-message", message: { role: "user", content: text } });
        } catch {}
        return;
      }
      if (isVapiAvailable()) {
        startVapiCall(text);
        return;
      }
      if (liveRef.current || phaseRef.current === "listening") {
        liveRef.current = false;
        endConversation().then(() => ask(text));
        return;
      }
      ask(text);
    },
    [ask, endConversation, push, startVapiCall],
  );

  const onPickLocation = useCallback(
    ({ location, homeCourt }) => {
      const msg = homeCourt
        ? `Tie my booked court ${homeCourt.venueName} (${location}) as the team location. Now show the team logo picker.`
        : `Set team location to ${location}. Now show the team logo picker.`;
      sendTextToAI(msg);
    },
    [sendTextToAI],
  );

  const onPickLogo = useCallback(
    (logo) => {
      const msg = logo?.path
        ? `Use team logo ${logo.name} (${logo.path}). Now propose creating the team.`
        : "Skip team logo. Now propose creating the team.";
      sendTextToAI(msg);
    },
    [sendTextToAI],
  );

  const sendDraft = useCallback(() => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    sendTextToAI(text);
  }, [draft, sendTextToAI]);

  const arcDiameter = width * 2.4;
  const arcHeight = 176 + insets.bottom;
  const hasMessages = messages.length > 0;
  const busy = phase === "thinking";

  return (
    <View style={{ flex: 1, backgroundColor: PAPER }}>
      <StatusBar barStyle="dark-content" backgroundColor={PAPER} />
      <LinearGradient colors={["#FAFAF8", "#EEEEEA"]} style={StyleSheet.absoluteFill} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <RoundButton icon="arrow-back" label="Go back" onPress={close} />
        <Text style={styles.title} accessibilityRole="header">
          Flash <Text style={{ color: SOFT }}>AI</Text>
        </Text>
        <RoundButton
          icon={speakReplies ? "volume-high-outline" : "volume-mute-outline"}
          label={speakReplies ? "Mute spoken replies" : "Speak replies aloud"}
          onPress={() => setSpeakReplies((v) => !v)}
        />
      </View>

      {hasMessages ? (
        <ScrollView
          ref={scrollRef}
          style={{
            flex: 1,
            // Clip messages cleanly above the composer / bottom arc so text never shows behind the input box.
            marginBottom: keyboardInset > 0 ? keyboardInset + 72 : arcHeight + (typing ? 72 : 0),
          }}
          contentContainerStyle={{
            paddingHorizontal: 24,
            paddingTop: 4,
            paddingBottom: 16,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          <View style={[styles.wave, styles.waveCompact]}>
            <Waveform phase={phase} />
          </View>
          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Flash AI  •  {available ? "App assistant" : "Unavailable right now"}</Text>
            </View>
            <TouchableOpacity onPress={newChat} style={styles.tag} accessibilityRole="button" accessibilityLabel="Start a new chat">
              <Ionicons name="refresh" size={12} color={MUTED} />
              <Text style={styles.tagText}>New chat</Text>
            </TouchableOpacity>
          </View>
          {messages.map((m) => (
            <Message
              key={m.id}
              item={m}
              onPlanChange={updatePlan}
              onOpenCourt={openCourt}
              onPickLocation={onPickLocation}
              onPickLogo={onPickLogo}
              onPostRequirement={postRequirement}
              onUpdateMessage={updateMessage}
              notificationHandlers={notificationHandlers}
              onAddToCalendar={reopenCalendar}
              eventHandlers={eventHandlers}
            />
          ))}
          {busy ? <Text style={styles.thinking}>Thinking…</Text> : null}
        </ScrollView>
      ) : (
        <>
          <View style={styles.wave}>
            <Waveform phase={phase} />
          </View>
          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Flash AI  •  {available ? "App assistant" : "Unavailable right now"}</Text>
            </View>
          </View>
          <View style={styles.hero}>
          <View style={{ opacity: greetingReady ? 1 : 0 }}>
            <Text style={styles.headline}>
              {greeting.lead}
              {greeting.italic ? (
                <>
                  {"\n"}
                  <Text style={styles.headlineItalic}>{greeting.italic}</Text>
                </>
              ) : null}
            </Text>
            <Text style={styles.subtitle}>{greeting.subtitle}</Text>
          </View>
          <View style={styles.chips}>
            {SUGGESTIONS.map((s) => (
              <TouchableOpacity
                key={s.label}
                onPress={() => ask(s.prompt)}
                disabled={busy || !available}
                activeOpacity={0.8}
                style={styles.chip}
                accessibilityRole="button"
              >
                <Text style={styles.chipText}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        </>
      )}

      {/* Bottom arc */}
      <View pointerEvents="box-none" style={[styles.arcWrap, { height: arcHeight }]}>
        <View
          pointerEvents="none"
          style={[
            styles.arc,
            {
              width: arcDiameter,
              height: arcDiameter,
              borderRadius: arcDiameter / 2,
              left: (width - arcDiameter) / 2,
            },
          ]}
        />
        <View style={styles.micArea} pointerEvents="box-none">
          <MicButton phase={phase} live={live} onPress={onMicPress} disabled={busy || !available} />
          <Text style={styles.status}>{available ? statusText(phase, live) : "Flash AI is unavailable"}</Text>
        </View>
        <View style={[styles.cornerLeft, { bottom: insets.bottom + 18 }]}>
          <RoundButton
            icon={typing ? "mic-outline" : "chatbubble-ellipses-outline"}
            label={typing ? "Switch to voice" : "Type instead"}
            onPress={() => setTyping((v) => !v)}
            size={42}
            iconSize={18}
          />
        </View>
        <View style={[styles.cornerRight, { bottom: insets.bottom + 18 }]}>
          <RoundButton icon="close" label="Close Flash AI" onPress={close} size={42} iconSize={18} />
        </View>
      </View>

      {typing ? (
        <View
          style={[
            styles.composer,
            { bottom: keyboardInset > 0 ? keyboardInset + 10 : arcHeight + 12 },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask about your teams, schedule or bills…"
            placeholderTextColor={SOFT}
            style={styles.input}
            autoFocus
            returnKeyType="send"
            onSubmitEditing={sendDraft}
            maxLength={1000}
            editable={available}
          />
          <TouchableOpacity
            onPress={sendDraft}
            disabled={!draft.trim() || busy || !available}
            style={[styles.send, (!draft.trim() || busy) && { opacity: 0.4 }]}
            accessibilityRole="button"
            accessibilityLabel="Send"
          >
            <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },
  title: {
    color: INK,
    fontSize: 17,
    fontFamily: fonts.bold,
  },
  roundBtn: {
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: LINE,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  wave: {
    marginTop: 44,
    height: 130,
    alignItems: "center",
    justifyContent: "center",
  },
  waveCompact: {
    marginTop: 20,
    height: 110,
  },
  waveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  barShadow: {
    width: 24,
    borderRadius: 12,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 3, height: 6 },
    elevation: 5,
    backgroundColor: "#FFFFFF",
  },
  barOuter: {
    width: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.04)",
  },
  barInner: {
    width: 11,
    borderRadius: 6,
    backgroundColor: "#0E0E0E",
  },
  tagRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginTop: 26,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E7E7E2",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagText: {
    color: MUTED,
    fontSize: 11,
    fontFamily: fonts.medium,
  },
  hero: {
    alignItems: "center",
    paddingHorizontal: 24,
    marginTop: 18,
  },
  headline: {
    color: INK,
    fontSize: 38,
    lineHeight: 46,
    fontFamily: fonts.jakartaSemiBold,
    letterSpacing: -1,
    textAlign: "center",
  },
  headlineItalic: {
    color: "#9C9C97",
    fontFamily: fonts.serifItalic,
    fontSize: 46,
    letterSpacing: 0,
  },
  subtitle: {
    color: MUTED,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fonts.medium,
    textAlign: "center",
    marginTop: 10,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
    marginTop: 22,
  },
  chip: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 18,
    paddingVertical: 10,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  chipText: {
    color: INK,
    fontSize: 14,
    fontFamily: fonts.semiBold,
  },
  userRow: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: "#E7E7E2",
    borderRadius: 18,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: 14,
  },
  userText: {
    color: "#3A3A37",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
  },
  aiRow: {
    alignSelf: "stretch",
    marginBottom: 18,
  },
  aiText: {
    color: INK,
    fontSize: 17,
    lineHeight: 25,
    fontFamily: fonts.medium,
  },
  toolRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  toolChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  toolText: {
    color: MUTED,
    fontSize: 10,
    fontFamily: fonts.semiBold,
  },
  thinking: {
    color: SOFT,
    fontSize: 15,
    fontFamily: fonts.serifItalic,
  },
  arcWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  arc: {
    position: "absolute",
    top: 0,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 8,
  },
  micArea: {
    position: "absolute",
    top: 30,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  micWrap: {
    width: 104,
    height: 104,
    alignItems: "center",
    justifyContent: "center",
  },
  micHalo: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(214,70,70,0.22)",
  },
  micPulse: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(214,70,70,0.35)",
  },
  mic: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,120,120,0.35)",
    shadowColor: "#7A1212",
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  status: {
    color: MUTED,
    fontSize: 12,
    fontFamily: fonts.medium,
    marginTop: 2,
  },
  cornerLeft: {
    position: "absolute",
    left: 22,
  },
  cornerRight: {
    position: "absolute",
    right: 22,
  },
  composer: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 26,
    borderWidth: 1,
    borderColor: LINE,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  input: {
    flex: 1,
    color: INK,
    fontSize: 15,
    fontFamily: fonts.medium,
    paddingVertical: 8,
  },
  send: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: INK,
    alignItems: "center",
    justifyContent: "center",
  },
});
