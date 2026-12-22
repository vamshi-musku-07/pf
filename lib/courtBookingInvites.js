import AsyncStorage from "@react-native-async-storage/async-storage";

const keyFor = (bookingId) => `court_booking_invites_v1:${bookingId}`;

/** Contacts invited to a court booking, stored on this device per booking. */
export async function readCourtBookingInvites(bookingId) {
  if (!bookingId) return [];
  try {
    const raw = await AsyncStorage.getItem(keyFor(bookingId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function writeCourtBookingInvites(bookingId, list) {
  if (!bookingId) return;
  try {
    await AsyncStorage.setItem(keyFor(bookingId), JSON.stringify(list));
  } catch {
    /* non-fatal */
  }
}
