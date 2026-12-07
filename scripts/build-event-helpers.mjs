import fs from "fs";

const indexPath = "app/events/index.jsx";
let s = fs.readFileSync(indexPath, "utf8");
const start = s.indexOf("const GOOGLE_MAPS_API_KEY");
const end = s.indexOf("const EventCard");
let chunk = s.slice(start, end);
chunk = chunk.replace(/require\("\.\.\/assets/g, 'require("@/assets');
chunk = chunk.replace(/^const GOOGLE_MAPS_API_KEY = .*;\n/, "");

const header = `import { useState } from "react";
import { Modal, Pressable, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getAppTheme } from "@/constants/appearanceTheme";
import { LUMA } from "@/components/events/EventsHome";

export const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

`;

let body = chunk
  .replace(/const FieldErrorText/, "export const FieldErrorText")
  .replace(/const CategoryPicker/, "export const CategoryPicker");

const exports = `
export {
  normalizeEventDateToInput,
  parseEventDateInput,
  formatEventDateLabel,
  formatDate,
  formatDateTime,
  getEventDateTime,
  isEventEnded,
  isEventCancelled,
  getParticipantCount,
  isEventFull,
  getEventCreatorId,
  isEventOwner,
  isUserJoinedEvent,
  isEventPastOrInactive,
  sortEventsForDisplay,
  buildEventSections,
  getErrorMessage,
  buildEventRecurrence,
  parseJoinBlockReason,
  validateCreateForm,
  parseCreateFormApiErrors,
  CREATE_FIELD_MESSAGES,
  getCatConfig,
  getEventsTheme,
  getCategoryIcon,
  getCategoryShort,
  getCategoryBadge,
  chunkPairs,
  CATEGORIES,
};
`;

fs.writeFileSync("lib/eventPageHelpers.js", header + body + exports);
console.log("Wrote lib/eventPageHelpers.js");