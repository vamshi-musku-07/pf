import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { Image, Platform } from "react-native";

export const DEFAULT_PROFILE_IMAGE = require("../assets/images/default_profile.webp");

// Static preset avatar images (flat vector circular characters)
export const PRESET_PROFILE_IMAGES = [
  { key: "preset01", source: require("../assets/profile-images/preset-01.jpg") },
  { key: "preset02", source: require("../assets/profile-images/preset-02.jpg") },
  { key: "preset03", source: require("../assets/profile-images/preset-03.jpg") },
  { key: "preset04", source: require("../assets/profile-images/preset-04.jpg") },
  { key: "preset05", source: require("../assets/profile-images/preset-05.jpg") },
  { key: "preset06", source: require("../assets/profile-images/preset-06.jpg") },
  { key: "preset07", source: require("../assets/profile-images/preset-07.jpg") },
  { key: "preset08", source: require("../assets/profile-images/preset-08.jpg") },
  { key: "preset09", source: require("../assets/profile-images/preset-09.jpg") },
  { key: "preset10", source: require("../assets/profile-images/preset-10.jpg") },
  { key: "preset11", source: require("../assets/profile-images/preset-11.jpg") },
  { key: "preset12", source: require("../assets/profile-images/preset-12.jpg") },
  { key: "preset13", source: require("../assets/profile-images/preset-13.jpg") },
  { key: "preset14", source: require("../assets/profile-images/preset-14.jpg") },
  { key: "preset15", source: require("../assets/profile-images/preset-15.jpg") },
  { key: "preset16", source: require("../assets/profile-images/preset-16.jpg") },
  { key: "preset17", source: require("../assets/profile-images/preset-17.jpg") },
  { key: "preset18", source: require("../assets/profile-images/preset-18.jpg") },
  { key: "preset19", source: require("../assets/profile-images/preset-19.jpg") },
  { key: "preset20", source: require("../assets/profile-images/preset-20.jpg") },
  { key: "preset21", source: require("../assets/profile-images/preset-21.jpg") },
];

/** Resolve gallery, camera, or bundled preset URIs to a file:// path FileSystem can read. */
export const resolveReadableImageUri = async ({ uri, assetModule }) => {
  if (uri?.startsWith("file://") || uri?.startsWith("content://")) {
    return uri;
  }

  const cachePath = `${FileSystem.cacheDirectory}profile-upload-${Date.now()}.jpg`;

  if (assetModule) {
    const resolved = Image.resolveAssetSource(assetModule);
    if (resolved?.uri?.startsWith("file://") || resolved?.uri?.startsWith("content://")) {
      return resolved.uri;
    }
    if (resolved?.uri?.startsWith("http://") || resolved?.uri?.startsWith("https://")) {
      const { uri: downloaded } = await FileSystem.downloadAsync(
        resolved.uri,
        cachePath,
      );
      return downloaded;
    }

    const asset = Asset.fromModule(assetModule);
    await asset.downloadAsync();

    const candidates = [asset.localUri, asset.uri, uri].filter(Boolean);
    for (const candidate of candidates) {
      if (
        candidate.startsWith("file://") ||
        candidate.startsWith("content://")
      ) {
        return candidate;
      }
      if (candidate.startsWith("http://") || candidate.startsWith("https://")) {
        const { uri: downloaded } = await FileSystem.downloadAsync(
          candidate,
          cachePath,
        );
        return downloaded;
      }
    }

    if (Platform.OS === "android") {
      for (const candidate of candidates) {
        try {
          await FileSystem.copyAsync({ from: candidate, to: cachePath });
          return cachePath;
        } catch {
          // try next candidate
        }
      }
      if (resolved?.uri) {
        try {
          await FileSystem.copyAsync({ from: resolved.uri, to: cachePath });
          return cachePath;
        } catch {
          // fall through
        }
      }
    }
  }

  if (uri?.startsWith("http://") || uri?.startsWith("https://")) {
    const { uri: downloaded } = await FileSystem.downloadAsync(uri, cachePath);
    return downloaded;
  }

  throw new Error("Could not read image file for upload.");
};

/** Base64 JSON upload — reliable on EAS/Android release (multipart fetch often fails). */
export const buildProfileImagePayload = async ({ uri, mimeType, assetModule }) => {
  const readableUri = await resolveReadableImageUri({ uri, assetModule });

  const file = await FileSystem.readAsStringAsync(readableUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return {
    file,
    mimetype: mimeType || "image/jpeg",
  };
};

export const buildPresetImagePayload = async (assetModule) => {
  const expoAsset = Asset.fromModule(assetModule);
  await expoAsset.downloadAsync();
  const uri = expoAsset.localUri || expoAsset.uri;
  const payload = await buildProfileImagePayload({ uri, mimeType: "image/jpeg", assetModule });
  return { payload, uri };
};
