import fs from "fs";

const path = "app/events/index.jsx";
let lines = fs.readFileSync(path, "utf8").split("\n");

const dropRange = (from, to) => {
  lines.splice(from - 1, to - from + 1);
};

// 1-based line numbers from original index before any edits
dropRange(3195, 4623);

let text = lines.join("\n");

const helperImport = `import {
  buildEventRecurrence,
  chunkPairs,
  CREATE_FIELD_MESSAGES,
  FieldErrorText,
  CategoryPicker,
  formatEventDateLabel,
  getErrorMessage,
  getEventsTheme,
  getEventDateTime,
  isEventCancelled,
  isEventEnded,
  isEventOwner,
  isEventPastOrInactive,
  isUserJoinedEvent,
  parseCreateFormApiErrors,
  sortEventsForDisplay,
  validateCreateForm,
} from "@/lib/eventPageHelpers";
import { getEventStyles } from "@/lib/eventPageStyles";
`;

text = text.replace(
  /const GOOGLE_MAPS_API_KEY = process\.env\.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;\n\n\/\*\* Normalize API[\s\S]*?const CategoryPicker = \(\{ value, onChange, theme = T \}\) => \{[\s\S]*?\};\n\nconst EventCard/,
  helperImport + "\nconst EventCard",
);

text = text.replace(/\nconst getEventStyles = \(theme\) => \(\{[\s\S]*?\}\);\n?$/, "\n");

// Navigation
text = text.replace(
  /const openEventDetails = useCallback\(async \(eventId\) => \{[\s\S]*?\}, \[refreshEventDetails\]\);/,
  `const openEventDetails = useCallback((eventId) => {
    if (!eventId) return;
    router.push(\`/events/\${eventId}\`);
  }, [router]);`,
);

text = text.replace(
  /useEffect\(\(\) => \{\s*if \(\s*!isSignedIn \|\|\s*!eventIdParam \|\|[\s\S]*?\}, \[eventIdParam, isSignedIn, openEventDetails\]\);/,
  `useEffect(() => {
    if (!isSignedIn || !eventIdParam || handledEventIdRef.current === eventIdParam) return;
    handledEventIdRef.current = eventIdParam;
    router.replace(\`/events/\${eventIdParam}\`);
  }, [eventIdParam, isSignedIn, router]);`,
);

text = text.replace(
  /useEffect\(\(\) => \{\s*if \(!isSignedIn \|\| !shareIdParam[\s\S]*?\}, \[fetchUserProfiles, isSignedIn, shareIdParam\]\);/,
  `useEffect(() => {
    if (!isSignedIn || !shareIdParam || handledShareIdRef.current === shareIdParam) return;
    handledShareIdRef.current = shareIdParam;
    router.replace(\`/events/share?\${new URLSearchParams({ shareId: shareIdParam }).toString()}\`);
  }, [isSignedIn, shareIdParam, router]);`,
);

// Actually share route might not exist - user said push to event id when share resolves. Keep getEventByShareId and replace to /events/id
text = text.replace(
  /router\.replace\(`\/events\/share\?\$\{new URLSearchParams\(\{ shareId: shareIdParam \}\)\.toString\(\)\}`\);/,
  `(async () => {
      try {
        const data = await getEventByShareIdAPI(shareIdParam);
        const sharedEvent = data?.event || data;
        if (sharedEvent?._id) router.replace(\`/events/\${sharedEvent._id}\`);
      } catch (err) {
        Alert.alert("Invite Error", getErrorMessage(err, "This event invite is no longer available."));
      }
    })();`,
);

// handleScannedJoinInput navigation
text = text.replace(
  /setShowJoinEvent\(false\);\s*setJoinEventUrl\(""\);\s*setEventScanned\(false\);\s*setSelectedEvent\(event\);\s*setShowDetails\(true\);\s*fetchUserProfiles\(event\);/,
  `setShowJoinEvent(false);
      setJoinEventUrl("");
      setEventScanned(false);
      router.push(\`/events/\${event._id}\`);`,
);

// onEdit from lists
text = text.replace(/onEditEvent=\{\(ev\) => openEditEvent\(ev\)\}/g, "onEditEvent={(ev) => ev?._id && router.push(`/events/${ev._id}?edit=1`)}");

// handleDelete without setShowDetails
text = text.replace(/if \(selectedEvent\?\._id === eventId\) setShowDetails\(false\);\s*/g, "");

// Remove refresh on selectedEvent in onRefresh
text = text.replace(
  /if \(selectedEvent\?\._id\) \{\s*try \{\s*await refreshEventDetails\(selectedEvent\._id\);\s*\} catch \{\}\s*\}\s*/g,
  "",
);

// Remove unused details-only blocks - isOwner computed before return (lines ~2580)
text = text.replace(
  /const isOwner = selectedEvent[\s\S]*?const shareModalSheet = \{[\s\S]*?\};\n\n  const explorePane/,
  "const explorePane",
);

// Clean state that was only for details - manual patterns
const removeState = [
  "showDetails",
  "showOwnerMenu",
  "detailsLoading",
  "selectedEvent",
  "remindedEventIds",
  "slotForm",
  "pollForm",
  "commentText",
  "submittingAction",
  "detailsTab",
  "uploadingPhoto",
  "announcementForm",
  "showAnnouncementForm",
  "recapForm",
  "showRecapForm",
  "uploadingRecap",
  "showEditEvent",
  "editForm",
  "editPickerDate",
  "editShowDatePicker",
  "editShowTimePicker",
  "editTimeDisplay",
  "savingEdit",
  "cancellingEvent",
  "showShareModal",
  "shareEventLink",
  "showCheckinQR",
  "deletingCommentId",
  "editBannerAsset",
  "detailsScrollRef",
  "editScrollRef",
];

for (const key of removeState) {
  text = text.replace(new RegExp(`\\s*const \\[${key}[^\\n]*\\n`, "g"), "\n");
}

text = text.replace(/\s*const refreshEventDetails = useCallback[\s\S]*?\}, \[fetchUserProfiles\]\);\n/, "");
text = text.replace(/\s*const fetchUserProfiles = useCallback[\s\S]*?\}, \[\]\);\n/, "");
text = text.replace(/\s*const openEditEvent = [\s\S]*?setShowEditEvent\(true\);\s*\};\n/, "");
text = text.replace(/\s*const handleEditEvent = async[\s\S]*?finally \{ setSavingEdit\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleCancelEvent = [\s\S]*?\);\s*\};\n/, "");
text = text.replace(/\s*const handleAddSlot = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/g, "");
text = text.replace(/\s*const handleRemoveSlot = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleSlotSignupToggle = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleAddPoll = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleRemovePoll = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleVote = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleAddComment = async[\s\S]*?finally \{ setSubmittingAction\(false\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleDeleteComment = async[\s\S]*?finally \{ setDeletingCommentId\(null\); \}\s*\};\n/, "");
text = text.replace(/\s*const handleShareEvent = [\s\S]*?setShowShareModal\(true\);\s*\};\n/, "");
text = text.replace(/\s*const handleNativeShare = async[\s\S]*?\} catch \{ \/\* dismissed \*\/ \}\s*\};\n/, "");
text = text.replace(/\s*const scheduleReminder = async[\s\S]*?\};\n\n  \/\/ ── Photo upload/, "\n  // ── Photo upload");
text = text.replace(/\s*\/\/ ── Photo upload[\s\S]*?const handlePickRecapCover = async[\s\S]*?\};\n\n  const handleScannedJoinInput/, "\n  const handleScannedJoinInput");

text = text.replace(/const pickEditBanner[\s\S]*?const pickEventBanner/, "const pickEventBanner");
text = text.replace(/isDetailsOpen \? selectedEvent : null\) \|\|/, "null) ||");

text = text.replace(/if \(selectedEvent\?\._id === eventId\) await refreshEventDetails\(eventId\);\s*/g, "");

text = text.replace(/getEventByIdAPI,\s*/g, "");
text = text.replace(/,\s*getEventByIdAPI/g, "");

fs.writeFileSync(path, text);
console.log("Trimmed", path, "lines:", text.split("\n").length);