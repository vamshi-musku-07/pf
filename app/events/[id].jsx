import { useLocalSearchParams } from "expo-router";
import EventDetailsScreen from "@/components/events/EventDetailsScreen";

export default function EventDetailsRoute() {
  const params = useLocalSearchParams();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const eventId = typeof rawId === "string" ? rawId.trim() : "";

  return <EventDetailsScreen eventId={eventId} />;
}