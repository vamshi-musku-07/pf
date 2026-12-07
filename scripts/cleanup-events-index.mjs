import fs from "fs";

const path = "app/events/index.jsx";
let lines = fs.readFileSync(path, "utf8").split("\n");

const findLine = (pred) => {
  const i = lines.findIndex(pred);
  if (i < 0) throw new Error("not found: " + pred.toString());
  return i + 1;
};

// Remove dead card components (before EventsPage)
const eventPageStart = findLine((l) => l.startsWith("export default function EventsPage"));
lines.splice(86, eventPageStart - 1 - 86);

const helperImport = `import {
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
  normalizeEventDateToInput,
  parseCreateFormApiErrors,
  parseEventDateInput,
  parseJoinBlockReason,
  sortEventsForDisplay,
  validateCreateForm,
} from "@/lib/eventPageHelpers";
import { getEventStyles } from "@/lib/eventPageStyles";
`;

lines.splice(85, 0, helperImport);

// Re-find after splice
const idx = (needle) => lines.findIndex((l) => l.includes(needle));

const removeBlock = (startNeedle, endNeedleInclusive) => {
  const s = idx(startNeedle);
  const e = idx(endNeedleInclusive);
  if (s < 0 || e < s) return;
  lines.splice(s, e - s + 1);
};

removeBlock("const fetchUserProfiles = useCallback", "}, [fetchUserProfiles]);");
removeBlock("const refreshEventDetails = useCallback", "}, [fetchUserProfiles]);");
removeBlock("const openInMaps = (address)", "};");

removeBlock("const openEditEvent = (evOverride)", "};");

// openEditEvent ends at 1964 - handleEditEvent through handlePickRecapCover
removeBlock("const handleEditEvent = async", "};");

removeBlock("const handleCancelEvent = ()", "};");

const detailHandlers = [
  "const handleAddSlot = async",
  "const handleRemoveSlot = async",
  "const handleSlotSignupToggle = async",
  "const handleAddPoll = async",
  "const handleRemovePoll = async",
  "const handleVote = async",
  "const handleAddComment = async",
  "const handleDeleteComment = async",
  "const handleShareEvent = ()",
  "const handleNativeShare = async",
  "const scheduleReminder = async",
  "const handleAddPhoto = async",
  "const handleDeletePhoto = (photoId)",
  "const handleAddAnnouncement = async",
  "const handleDeleteAnnouncement = (id)",
  "const handlePostRecap = async",
  "const handlePickRecapCover = async",
];

for (const h of detailHandlers) {
  const s = idx(h);
  if (s < 0) continue;
  let e = s;
  let depth = 0;
  for (let i = s; i < lines.length; i++) {
    const line = lines[i];
    depth += (line.match(/\{/g) || []).length;
    depth -= (line.match(/\}/g) || []).length;
    if (i > s && line.trim() === "};" && depth <= 0) {
      e = i;
      break;
    }
  }
  lines.splice(s, e - s + 1);
}

const isOwner = idx("const isOwner = selectedEvent");
const explorePane = idx("const explorePane = (");
if (isOwner >= 0 && explorePane > isOwner) lines.splice(isOwner, explorePane - isOwner);

// trailing getEventStyles
const g = idx("const getEventStyles = (theme)");
if (g >= 0) lines = lines.slice(0, g);

let text = lines.join("\n");

text = text.replace(
  /const handleJoin = async \(eventId, evSnapshot\) => \{[\s\S]*?finally \{\s*setJoiningId\(null\);\s*\}\s*\};/,
  `const handleJoin = async (eventId, evSnapshot) => {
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
  };`,
);

text = text.replace(/  const detailsScrollRef = useRef\(null\);\n  const editScrollRef = useRef\(null\);\n/, "");
text = text.replace(/  \/\/ Details tabs\n\n  \/\/ Photo gallery\n\n  \/\/ Announcements\n\n  \/\/ Recap\n\n  \/\/ Edit event\n\n/, "");
text = text.replace(/  \/\/ Cancellation\n\n  \/\/ Share QR modal\n\n  \/\/ Check-in QR\n\n/, "");

// Slim EventApi imports
text = text.replace(
  /import \{\n  addEventCommentAPI,\n  addPollAPI,\n  addSignupSlotAPI,\n  createEventAPI,\n  deleteEventAPI,\n  deleteEventCommentAPI,\n  getEventByShareIdAPI,\n  getEventsAPI,\n  getMyEventsAPI,\n  getJoinedEventsAPI,\n  getNearbyEventsAPI,\n  joinEventAPI,\n  leaveEventAPI,\n  removePollAPI,\n  removeSignupSlotAPI,\n  signUpForSlotAPI,\n  updateEventAPI,\n  voteOnPollAPI,\n  withdrawFromSlotAPI,\n\} from "@\/services\/EventApi";/,
  `import {
  createEventAPI,
  deleteEventAPI,
  getEventByShareIdAPI,
  getEventsAPI,
  getMyEventsAPI,
  getJoinedEventsAPI,
  getNearbyEventsAPI,
  joinEventAPI,
  leaveEventAPI,
} from "@/services/EventApi";`,
);

text = text.replace(
  /import \{\n  addEventPhotoAPI,\n  deleteEventPhotoAPI,\n  addAnnouncementAPI,\n  deleteAnnouncementAPI,\n  postRecapAPI,\n\} from "@\/services\/EventApi";\n/,
  "",
);

text = text.replace(/import \* as Notifications from "expo-notifications";\n/, "");
text = text.replace(/import QRCode from "react-native-qrcode-svg";\n/, "");
text = text.replace(/import \{ createEventShareLink, extractEventShareId, shareEventInvite \}/, "import { extractEventShareId, shareEventInvite }");

fs.writeFileSync(path, text);
console.log("Cleaned", path, "lines:", text.split("\n").length);