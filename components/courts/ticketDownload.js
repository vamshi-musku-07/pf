import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Platform, Share, ToastAndroid } from "react-native";

const DOWNLOAD_DIR_KEY = "vybe-ticket-download-dir";
const DOWNLOADS_URI = "content://com.android.externalstorage.documents/tree/primary%3ADownload";

export function notify(message) {
  if (Platform.OS === "android") ToastAndroid.show(message, ToastAndroid.SHORT);
}

async function downloadsDirectory() {
  const saved = await AsyncStorage.getItem(DOWNLOAD_DIR_KEY);
  if (saved) return saved;
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(DOWNLOADS_URI);
  if (!permission.granted) return "";
  await AsyncStorage.setItem(DOWNLOAD_DIR_KEY, permission.directoryUri);
  return permission.directoryUri;
}

async function writeTicketPng(directory, filename, base64) {
  const uri = await FileSystem.StorageAccessFramework.createFileAsync(directory, filename, "image/png");
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
}

/**
 * Download a ticket pass PNG and save it to Downloads (Android, via the folder
 * the user picks once) or hand it to the share sheet (iOS). Returns true when saved.
 */
export async function saveTicketPng({ url, filename, headers }) {
  if (!url) {
    notify("Couldn't download this ticket");
    return false;
  }
  const name = String(filename || "PlayFlash-ticket").replace(/[^A-Za-z0-9_-]/g, "");
  try {
    const directory = Platform.OS === "android" ? await downloadsDirectory() : "";
    if (Platform.OS === "android" && !directory) return false;
    const dest = `${FileSystem.cacheDirectory}${name}.png`;
    const file = await FileSystem.downloadAsync(url, dest, headers ? { headers } : undefined);
    const type = String(file.headers?.["Content-Type"] || file.headers?.["content-type"] || "");
    if (file.status !== 200 || type.includes("json") || type.includes("text/html")) {
      notify("Couldn't download this ticket");
      return false;
    }
    if (Platform.OS === "ios") {
      await Share.share({ url: file.uri });
      return true;
    }
    const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
    try {
      await writeTicketPng(directory, `${name}.png`, base64);
    } catch {
      await AsyncStorage.removeItem(DOWNLOAD_DIR_KEY);
      const next = await downloadsDirectory();
      if (!next) return false;
      await writeTicketPng(next, `${name}-${Date.now()}.png`, base64);
    }
    notify("Ticket saved to Downloads");
    return true;
  } catch {
    notify("Couldn't save the ticket");
    return false;
  }
}
