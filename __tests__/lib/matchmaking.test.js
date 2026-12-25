import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { createMatchService, initialSearch } from "@/features/matchmaking/service";
import { recommendations, me } from "@/features/matchmaking/players";
import { sports, areas, defaults } from "@/features/matchmaking/sports";
import { venues } from "@/features/matchmaking/courts";

const { sport, area, filters } = initialSearch;
let api;
beforeEach(() => {
  jest.useFakeTimers();
  api = createMatchService();
});
afterEach(() => jest.useRealTimers());

test.each(sports)("$name has candidates, courts, games and all challenge states", async (s) => {
  const players = recommendations(s, area, defaults(s));
  expect(players.length).toBeGreaterThan(0);
  expect(players.every((p) => p.away <= 5 && p.cost <= 300)).toBe(true);
  expect(await api.getRecommendedCourts(s, area, players[0])).toHaveLength(3);
  expect(await api.getOpenMatches(s)).toHaveLength(3);
  expect(await api.getChallenges(s)).toHaveLength(4);
});

test("nearby honors location, verified, availability, radius, rating, reliability and budget", async () => {
  const set = {
    ...filters,
    now: true,
    verified: true,
    reliability: 95,
    radius: 10,
    rating: 100,
    budget: 200,
  };
  const nearby = await api.getNearbyPlayers(sport, areas[1], set);
  expect(nearby.length).toBeGreaterThan(0);
  nearby.forEach((p, i) => {
    expect(
      p.verified &&
        p.slot.now &&
        p.away <= 10 &&
        p.reliability >= 95 &&
        p.cost <= 200 &&
        Math.abs(p.rating - me.rating) <= 100,
    ).toBe(true);
    if (i) expect(p.away).toBeGreaterThanOrEqual(nearby[i - 1].away);
  });
  expect(recommendations(sport, area, { ...filters, budget: 0 })).toEqual([]);
});
test("search cancellation, simulated timeout, declination and retry", async () => {
  const start = (simulation) =>
    api.startMatchmaking({ ...initialSearch, simulation, exclude: [] }, jest.fn());
  const task = start("Normal");
  api.cancelMatchmaking(task);
  expect(await task.result).toEqual({ cancelled: true });
  const timeout = start("Timeout"),
    normal = start("Normal");
  await jest.advanceTimersByTimeAsync(4000);
  expect(await timeout.result).toEqual({ timeout: true });
  const { opponent } = await normal.result;
  expect(opponent.name).toBe("Rahul Sharma");
  const decline = expect(
    api.acceptMatch({ ...initialSearch, simulation: "Declined", opponent }, {}),
  ).rejects.toThrow("available");
  const aborted = api.acceptMatch({ ...initialSearch, opponent }, { aborted: true });
  await jest.advanceTimersByTimeAsync(1500);
  await decline;
  expect(await aborted).toBeNull();
  const pending = api.acceptMatch({ ...initialSearch, opponent }, {});
  await jest.advanceTimersByTimeAsync(1500);
  const m = await pending;
  expect(m.status).toBe("Accepted");
  await expect(api.selectCourt(m.id, venues(sport, area)[0], "Confirmed", "Court taken")).rejects.toThrow(
    "filled",
  );
  await api.selectCourt(m.id, venues(sport, area)[1], "Confirmed");
  await api.chat(m.id, "hello");
  await api.checkIn(m.id);
  expect(await api.getMatchLobby(m.id)).toMatchObject({
    checked: true,
    chats: ["hello"],
    booking: "Confirmed",
  });
  await api.replacePlayer(m.id, 2);
  expect(await api.getMatchLobby(m.id)).toMatchObject({ opponent: 2, chats: [], checked: false });
});
test("send once, reschedule, accept, decline, cancel and simulate failure", async () => {
  const [received, sent] = await api.getChallenges(sport);
  await api.declineChallenge(received.id);
  await api.cancelChallenge(sent.id);
  expect(await api.getChallenges(sport)).toHaveLength(2);
  const payload = { ...sent, opponent: 2 };
  const first = api.sendChallenge(payload);
  const second = expect(api.sendChallenge(payload)).rejects.toThrow("already");
  await jest.advanceTimersByTimeAsync(500);
  const invite = await first;
  await second;
  await api.rescheduleChallenge(invite.id, { at: Date.now() + 86400000 });
  expect((await api.acceptChallenge(invite.id)).status).toBe("Accepted");
  const load = expect(api.getRecommendedPlayers(sport, area, filters, "Offline")).rejects.toThrow(
    "connection",
  );
  await jest.advanceTimersByTimeAsync(300);
  await load;
});
test("hosting, joining and leaving are consistent across views", async () => {
  const [game] = await api.getOpenMatches(sport);
  await api.joinOpenGame(game.id);
  expect((await api.getOpenMatches(sport))[0].members).toHaveLength(game.capacity);
  await expect(api.joinOpenGame(game.id)).rejects.toThrow("full");
  await api.leaveOpenGame(game.id);
  expect((await api.getOpenMatches(sport))[0].members).toEqual(game.members);
  const own = await api.createOpenGame({ ...game, visibility: "Private" });
  expect((await api.getOpenMatches(sport))[0]).toEqual(own);
  expect(own.members).toEqual([0]);
});
