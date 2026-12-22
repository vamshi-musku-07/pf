import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  getDailySteps,
  getHeartRate,
  getTodaySummary,
  getWorkouts,
  hasPermissions,
  isAvailable,
  openHealthSettings,
  providerName,
  requestPermissions,
} from "@/lib/health";
import { addDays, startOfDay } from "@/lib/health/shared";
import {
  clearHealthCache,
  isHealthDisabled,
  readHealthCache,
  setHealthDisabled,
  writeHealthCache,
} from "@/lib/healthActivityCache";

/**
 * status: "loading" | "unavailable" | "disconnected" | "connected"
 * reason (when unavailable): "unsupported" | "not_installed" | "update_required"
 */
export default function useHealthActivity({ days = 7, detailed = false } = {}) {
  const [status, setStatus] = useState("loading");
  const [reason, setReason] = useState(null);
  const [today, setToday] = useState(null);
  const [dailySteps, setDailySteps] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [heartToday, setHeartToday] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const applyData = useCallback((d) => {
    if (!d) return;
    if (d.today) setToday(d.today);
    if (Array.isArray(d.dailySteps)) setDailySteps(d.dailySteps);
    if (Array.isArray(d.workouts)) setWorkouts(d.workouts);
    if (Array.isArray(d.heartToday)) setHeartToday(d.heartToday);
  }, []);

  const loadData = useCallback(async () => {
    const now = new Date();
    const [t, steps, wk, hr] = await Promise.all([
      getTodaySummary(),
      getDailySteps(days),
      detailed ? getWorkouts(addDays(startOfDay(), -13), now) : Promise.resolve(null),
      detailed ? getHeartRate(startOfDay(), now) : Promise.resolve(null),
    ]);
    const data = { today: t, dailySteps: steps };
    if (wk) data.workouts = wk;
    if (hr) data.heartToday = hr;
    applyData(data);
    const prev = (await readHealthCache()) || {};
    await writeHealthCache({ ...prev, ...data });
  }, [days, detailed, applyData]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    try {
      const avail = await isAvailable();
      if (!avail.available) {
        setReason(avail.reason);
        setStatus("unavailable");
        return;
      }
      setReason(null);
      if (await isHealthDisabled()) {
        setStatus("disconnected");
        return;
      }
      if (!(await hasPermissions())) {
        setStatus("disconnected");
        return;
      }
      setStatus("connected");
      await loadData();
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, [loadData]);

  const connect = useCallback(async () => {
    const avail = await isAvailable();
    if (!avail.available) {
      setReason(avail.reason);
      setStatus("unavailable");
      return false;
    }
    await setHealthDisabled(false);
    const ok = await requestPermissions();
    if (ok) {
      setStatus("connected");
      await loadData();
    }
    return ok;
  }, [loadData]);

  const disconnect = useCallback(async () => {
    await setHealthDisabled(true);
    await clearHealthCache();
    setToday(null);
    setDailySteps([]);
    setWorkouts([]);
    setHeartToday([]);
    setStatus("disconnected");
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (await isHealthDisabled()) return;
      const cached = await readHealthCache();
      if (alive && cached) applyData(cached);
    })();
    return () => {
      alive = false;
    };
  }, [applyData]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return {
    status,
    reason,
    providerName: providerName(),
    today,
    dailySteps,
    workouts,
    heartToday,
    refreshing,
    refresh,
    connect,
    disconnect,
    openSettings: openHealthSettings,
  };
}
