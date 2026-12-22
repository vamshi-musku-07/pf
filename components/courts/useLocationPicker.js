import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import LocationPermissionSheet from "./LocationPermissionSheet";
import LocationPickerSheet from "./LocationPickerSheet";
import { usePlace } from "./PlaceContext";
import {
  enableAndResolveLocation,
  getLocationPermissionStatus,
  openDeviceLocationSettings,
  resolveDeviceLocation,
} from "./locationService";

export function useLocationPicker({ autoPrompt = true } = {}) {
  const { place, ready, apply, placeRef } = usePlace();
  const [pickerVisible, setPickerVisible] = useState(false);
  const [permissionVisible, setPermissionVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const fetchingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const placeLabel = place?.primary || "Set location";
  const currentLabel = place?.label || null;

  const autoFetchLocation = useCallback(
    async ({ requestPermission = true, announceOff = true } = {}) => {
      if (fetchingRef.current) return null;
      if (placeRef.current?.mode === "city") return placeRef.current;
      fetchingRef.current = true;

      try {
        const status = await getLocationPermissionStatus();

        if (!status.servicesEnabled) {
          if (announceOff && !placeRef.current) setPermissionVisible(true);
          return placeRef.current;
        }

        const resolved = await resolveDeviceLocation({ requestPermission });
        if (placeRef.current?.mode === "city") return placeRef.current;
        if (resolved) {
          const next = await apply({ ...resolved, mode: "gps" });
          if (mountedRef.current) setPermissionVisible(false);
          return next;
        }

        if (announceOff && !placeRef.current) {
          const after = await getLocationPermissionStatus();
          if (!after.servicesEnabled || !after.granted) {
            setPermissionVisible(true);
          }
        }
        return placeRef.current;
      } catch {
        if (announceOff && !placeRef.current) {
          const status = await getLocationPermissionStatus().catch(() => null);
          if (status && (!status.servicesEnabled || !status.granted)) {
            setPermissionVisible(true);
          }
        }
        return placeRef.current;
      } finally {
        fetchingRef.current = false;
      }
    },
    [apply, placeRef]
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!autoPrompt || !ready || cancelled) return;
      if (placeRef.current) return;

      const status = await getLocationPermissionStatus();
      if (cancelled || placeRef.current) return;

      // Production pattern: custom sheet first; OS prompt only after Allow.
      if (!status.servicesEnabled || !status.granted) {
        setPermissionVisible(true);
        return;
      }

      await autoFetchLocation({
        requestPermission: false,
        announceOff: false,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [autoFetchLocation, autoPrompt, placeRef, ready]);

  useEffect(() => {
    let resumeTimer;
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        if (resumeTimer) clearTimeout(resumeTimer);
        return;
      }
      resumeTimer = setTimeout(() => {
        if (!mountedRef.current || fetchingRef.current) return;
        if (placeRef.current?.mode === "city") return;
        autoFetchLocation({ requestPermission: false, announceOff: false });
      }, 1200);
    });
    return () => {
      if (resumeTimer) clearTimeout(resumeTimer);
      sub.remove();
    };
  }, [autoFetchLocation, placeRef]);

  const onSelectCity = useCallback(
    async (location) => {
      await apply({ ...location, mode: "city", latitude: null, longitude: null });
      setPickerVisible(false);
      setPermissionVisible(false);
    },
    [apply]
  );

  const onAllowLocation = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await enableAndResolveLocation();

      if (result.ok && result.location) {
        await apply({ ...result.location, mode: "gps" });
        setPermissionVisible(false);
        return;
      }

      if (result.reason === "permission_blocked") {
        Alert.alert(
          "Permission blocked",
          "Enable location for PlayFlash in system settings.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open settings", onPress: () => openDeviceLocationSettings() },
          ]
        );
        return;
      }

      if (result.reason === "permission_denied") {
        Alert.alert("Location", "Please allow location access to continue.");
        return;
      }

      if (result.reason === "services_off") {
        Alert.alert(
          "Location is off",
          "Turn on device location, then tap Allow again.",
          [
            { text: "Not now", style: "cancel" },
            { text: "Open settings", onPress: () => openDeviceLocationSettings() },
          ]
        );
        return;
      }

      Alert.alert("Location", result.message || "Couldn’t read GPS. Try again near a window.");
    } catch (error) {
      Alert.alert("Location", error?.message || "Couldn’t get location");
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [apply, busy]);

  const onManualLocation = useCallback(() => {
    setPermissionVisible(false);
    setPickerVisible(true);
  }, []);

  const onUseCurrent = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const status = await getLocationPermissionStatus();
      if (!status.granted || !status.servicesEnabled) {
        setPickerVisible(false);
        setPermissionVisible(true);
        return;
      }
      const result = await enableAndResolveLocation();
      if (result.ok && result.location) {
        await apply({ ...result.location, mode: "gps" });
        setPickerVisible(false);
        return;
      }
      if (result.reason === "permission_blocked" || result.reason === "services_off") {
        setPickerVisible(false);
        setPermissionVisible(true);
        return;
      }
      Alert.alert("Location", result.message || "Couldn’t read GPS. Try again near a window.");
    } catch (error) {
      Alert.alert("Location", error?.message || "Couldn’t get location");
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [apply, busy]);

  const close = useCallback(() => {
    if (pickerVisible) {
      setPickerVisible(false);
      return;
    }
    if (permissionVisible) {
      setPermissionVisible(false);
    }
  }, [permissionVisible, pickerVisible]);

  return {
    visible: pickerVisible || permissionVisible,
    pickerVisible,
    permissionVisible,
    busy,
    place: placeLabel,
    placeDetail: place,
    currentLabel,
    open: () => setPickerVisible(true),
    close,
    onSelectCity,
    onUseCurrent,
    onAllowLocation,
    onManualLocation,
    closePermission: () => setPermissionVisible(false),
    closePicker: () => setPickerVisible(false),
  };
}

export function LocationPickerHost({ picker }) {
  if (!picker) return null;
  return (
    <>
      <LocationPermissionSheet
        visible={picker.permissionVisible}
        busy={picker.busy}
        onAllow={picker.onAllowLocation}
        onManual={picker.onManualLocation}
        onClose={picker.closePermission}
      />
      <LocationPickerSheet
        visible={picker.pickerVisible}
        busy={picker.busy}
        currentLabel={picker.currentLabel}
        place={picker.placeDetail}
        onClose={picker.closePicker}
        onSelectCity={picker.onSelectCity}
        onUseCurrent={picker.onUseCurrent}
      />
    </>
  );
}
