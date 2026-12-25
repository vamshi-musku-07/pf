import { areas, defaults, sports } from "./sports";
import { getPlayerProfile, recommendations } from "./players";
import { venues } from "./courts";
import { seedChallenges, seedGames, nextSlot } from "./fixtures";

export const searchSteps = [
  "Searching nearby players…",
  "Checking availability…",
  "Comparing skill levels…",
  "Finding your best opponent…",
];
export const searchDuration = 4000;
export const offerSeconds = 20;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** @returns {never} */
function fail(message) {
  throw new Error(message);
}
const checkTime = (data) => {
  if (!(data.at > Date.now())) fail("Choose a time in the future.");
};

// In-memory, isolated per demo session. Only this adapter simulates transport latency.
export function createMatchService() {
  let state = { games: seedGames(), challenges: seedChallenges(), alerts: [] };
  let sequence = 0;
  const listeners = new Set();
  const patch = (changes) => {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  };
  const lobby = (id) =>
    state.challenges.find((c) => c.id === id) ?? fail("This match is no longer active.");
  const update = (id, values) => {
    const match = lobby(id);
    if (!match || match.status === "Completed") fail("This match is no longer active.");
    const next = { ...match, ...values };
    patch({ challenges: state.challenges.map((c) => (c.id === id ? next : c)) });
    return next;
  };
  const insert = (data, status) => {
    checkTime(data);
    const previous = state.challenges.find(
      (m) => m.sport === data.sport && m.opponent === data.opponent && m.status !== "Completed",
    );
    if (previous) fail("You already have a match or invitation with this player.");
    const match = { ...data, id: "m" + ++sequence, status, chats: [], booking: "Proposed" };
    patch({ challenges: [match, ...state.challenges] });
    return match;
  };
  const remove = async (id) => patch({ challenges: state.challenges.filter((c) => c.id !== id) });
  const changeMembers = (id, join) => {
    const game = state.games.find((g) => g.id === id);
    if (!game) fail("Game unavailable.");
    if (join && game.members.length >= game.capacity) fail("The game is full.");
    if (join) checkTime(game);
    const members = game.members.filter((x) => x !== 0);
    if (join) members.push(0);
    patch({ games: state.games.map((g) => (g === game ? { ...g, members } : g)) });
  };
  const active = (sport, id) =>
    state.challenges.some((m) => m.sport === sport.name && m.opponent === id && m.status !== "Completed");
  return {
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    snapshot: () => state,
    getOpenMatches: async (sport) => state.games.filter((g) => g.sport === sport.name),
    getChallenges: async (sport) => state.challenges.filter((c) => c.sport === sport.name),
    getPlayerProfile: async (...args) => getPlayerProfile(...args),
    getMatchLobby: async (id) => lobby(id),
    getRecommendedCourts: async (...args) => venues(...args),
    async getRecommendedPlayers(sport, area, filters, simulation) {
      await delay(240);
      if (simulation === "Offline") fail("Couldn’t load players. Check your connection and retry.");
      return recommendations(sport, area, filters);
    },
    getNearbyPlayers: async (sport, area, filters) => recommendations(sport, area, filters, true),
    startMatchmaking({ sport, area, filters, exclude, simulation }, step) {
      let timer,
        finish,
        count = 0;
      const result = new Promise((resolve) => {
        finish = resolve;
        step(searchSteps[0]);
        timer = setInterval(() => {
          if (++count < searchSteps.length) return step(searchSteps[count]);
          clearInterval(timer);
          const opponent = recommendations(sport, area, filters).find(
            (p) => !exclude.includes(p.id) && !active(sport, p.id),
          );
          resolve(simulation === "Timeout" ? { timeout: true } : { opponent });
        }, searchDuration / searchSteps.length);
      });
      return {
        result,
        cancel() {
          clearInterval(timer);
          finish({ cancelled: true });
        },
      };
    },
    cancelMatchmaking: (task) => task?.cancel(),
    async acceptMatch({ sport, area, filters, simulation, opponent }, signal) {
      await delay(1450);
      if (signal.aborted) return null;
      if (simulation === "Declined") fail("Your opponent is no longer available.");
      const slot = opponent.slot;
      const at = filters.now
        ? Date.now() + 1800000
        : nextSlot(slot.day === "Tomorrow" ? 1 : 0, slot.hour, slot.minutes);
      return insert(
        {
          sport: sport.name,
          opponent: opponent.id,
          type: filters.type,
          format: filters.format,
          duration: 60,
          at,
          venue: venues(sport, area)[0],
          split: "50 / 50",
        },
        "Accepted",
      );
    },
    async sendChallenge(data) {
      await delay(450);
      return insert(data, "Sent");
    },
    acceptChallenge: async (id) => update(id, { status: "Accepted" }),
    cancelChallenge: remove,
    declineChallenge: remove,
    async rescheduleChallenge(id, changes) {
      checkTime(changes);
      return update(id, {
        ...changes,
        status: lobby(id).status === "Received" ? "Sent" : lobby(id).status,
        booking: "Proposed",
        checked: false,
      });
    },
    async createOpenGame(data) {
      checkTime(data);
      const game = { ...data, id: "g" + ++sequence, members: [0], hosted: true };
      patch({ games: [game, ...state.games] });
      return game;
    },
    joinOpenGame: async (id) => changeMembers(id, true),
    leaveOpenGame: async (id) => changeMembers(id, false),
    async selectCourt(id, venue, booking, simulation) {
      const match = lobby(id);
      if (booking === "Confirmed") {
        if (simulation === "Court taken" && venue.id === 0)
          fail("That court just filled up. Choose another court.");
        if (
          state.challenges.some(
            (c) =>
              c.id !== id &&
              c.booking === "Confirmed" &&
              c.venue?.name === venue.name &&
              c.at < match.at + match.duration * 60000 &&
              match.at < c.at + c.duration * 60000,
          )
        )
          fail("That court is already taken for this time.");
      }
      return update(id, { venue, booking });
    },
    async checkIn(id) {
      return update(id, { checked: true });
    },
    async replacePlayer(id, opponent) {
      const m = lobby(id);
      if (
        active(
          sports.find((s) => s.name === m.sport),
          opponent,
        )
      )
        fail("Player unavailable. Try another player.");
      return update(id, { opponent, chats: [], checked: false });
    },
    async chat(id, text) {
      if (text.trim()) update(id, { chats: [...lobby(id).chats, text.trim()] });
    },
    async notify(sport) {
      patch({ alerts: [...new Set([...state.alerts, sport.name])] });
    },
  };
}

export const initialSearch = {
  sport: sports[0],
  area: areas[0],
  filters: defaults(sports[0]),
  simulation: "Normal",
};
