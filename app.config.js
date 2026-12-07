/**
 * Expo reads this instead of app.json alone.
 * Native Google Maps (Android MapView / iOS) need the key in the
 * platform config — EXPO_PUBLIC_* alone is not enough for react-native-maps.
 */
const appJson = require("./app.json");

const googleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "";

module.exports = () => {
  const expo = appJson.expo;

  return {
    ...expo,
    android: {
      ...expo.android,
      config: {
        ...(expo.android?.config || {}),
        googleMaps: {
          apiKey: googleMapsApiKey,
        },
      },
    },
    ios: {
      ...expo.ios,
      config: {
        ...(expo.ios?.config || {}),
        googleMapsApiKey,
      },
    },
  };
};
