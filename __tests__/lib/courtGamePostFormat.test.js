import { describe, expect, test } from "@jest/globals";
import {
  COURT_GAME_STATUS,
  buildCourtGamePostContent,
  courtGameStatusFor,
  filterExpiredCourtGamePosts,
  filterJoinableGames,
  filterVisibleCourtGamePosts,
  getCourtGamePostStatus,
  isCourtGamePostClosed,
  isCourtGamePostHidden,
  setCourtGamePostStatus,
  setCourtGamePostRef,
  setCourtGamePostGoing,
  getCourtGamePostEndMs,
  inferCourtGameEndMs,
  isCourtGamePostExpired,
  msUntilNextCourtGameExpiry,
  parseCourtGamePostContent,
  stripCourtGameMetaLines,
} from "@/lib/courtGamePostFormat";

const MIN = 60 * 1000;

test("first match shows only open, unexpired games hosted by someone else", () => {
  const now = Date.now();
  const open = { ...courtPost({ endsAtMs: now + MIN }), authorId: "host" };
  const feed = [
    { content: "Other community post" },
    open,
    { ...open, authorId: "me" },
    courtPost({ endsAtMs: now }),
    { content: setCourtGamePostStatus(open.content, COURT_GAME_STATUS.PRIVATE) },
    { content: setCourtGamePostStatus(open.content, COURT_GAME_STATUS.FULL) },
    { content: setCourtGamePostGoing(open.content, 6).content },
  ];
  expect(filterJoinableGames(feed, "me", now)).toEqual([open]);
  expect(filterJoinableGames(feed, "me", now + MIN)).toEqual([]);
});

function courtPost({ endsAtMs, when = "18th Dec, Fri · 7:30 PM - 8:30 PM", createdAt } = {}) {
  const [dateDisplay, timeRange] = when.split(" · ");
  return {
    _id: `p-${Math.random()}`,
    createdAt: createdAt || new Date(2026, 11, 18, 10, 0).toISOString(),
    content: buildCourtGamePostContent({
      sport: "Badminton",
      venueName: "Smash Arena",
      courtName: "Court 2",
      dateDisplay,
      timeRange,
      playersGoing: 2,
      playersNeeded: 4,
      description: "Bring your own racket",
      endsAtMs,
    }),
  };
}

describe("courtGamePostFormat build/parse", () => {
  test("round-trips fields including the slot end", () => {
    const endsAtMs = Date.UTC(2026, 11, 18, 15, 0);
    const parsed = parseCourtGamePostContent(courtPost({ endsAtMs }).content);
    expect(parsed).toMatchObject({
      sport: "Badminton",
      venue: "Smash Arena · Court 2",
      when: "18th Dec, Fri · 7:30 PM - 8:30 PM",
      playersGoing: 2,
      playersNeeded: 4,
      totalPlayers: 6,
      description: "Bring your own racket",
      endsAtMs,
    });
  });

  test("omits the Ends line when the end time is unknown", () => {
    const content = courtPost({ endsAtMs: 0 }).content;
    expect(content).not.toMatch(/Ends:/);
    expect(parseCourtGamePostContent(content).endsAtMs).toBeNull();
  });

  test("ignores a malformed Ends value", () => {
    const content = courtPost({ endsAtMs: Date.UTC(2026, 11, 18, 15) }).content.replace(
      /Ends: .*/,
      "Ends: not-a-date",
    );
    expect(parseCourtGamePostContent(content).endsAtMs).toBeNull();
  });

  test("non court-game posts are not parsed", () => {
    expect(parseCourtGamePostContent("Great match today!")).toBeNull();
    expect(parseCourtGamePostContent("")).toBeNull();
    expect(parseCourtGamePostContent(null)).toBeNull();
  });

  test("stripCourtGameMetaLines hides only the Ends line", () => {
    const content = courtPost({ endsAtMs: Date.UTC(2026, 11, 18, 15) }).content;
    const shown = stripCourtGameMetaLines(content);
    expect(shown).not.toMatch(/Ends:/);
    expect(shown).toMatch(/Venue: Smash Arena/);
    expect(shown).toMatch(/Bring your own racket/);
    expect(stripCourtGameMetaLines("Ends: plain post")).toBe("Ends: plain post");
  });
});

describe("courtGamePostFormat expiry", () => {
  const endsAtMs = Date.UTC(2026, 11, 18, 15, 0);

  test("is live before the slot ends and expired at/after the end", () => {
    const post = courtPost({ endsAtMs });
    expect(isCourtGamePostExpired(post, endsAtMs - 1)).toBe(false);
    expect(isCourtGamePostExpired(post, endsAtMs)).toBe(true);
    expect(isCourtGamePostExpired(post, endsAtMs + MIN)).toBe(true);
  });

  test("regular posts never expire", () => {
    const post = { content: "Weekend highlights", createdAt: "2020-01-01T00:00:00Z" };
    expect(isCourtGamePostExpired(post, Date.UTC(2030, 0, 1))).toBe(false);
    expect(getCourtGamePostEndMs(post)).toBeNull();
  });

  test("filterExpiredCourtGamePosts keeps regular and live games only", () => {
    const live = courtPost({ endsAtMs: endsAtMs + 60 * MIN });
    const ended = courtPost({ endsAtMs });
    const regular = { _id: "r", content: "Hello", createdAt: "2026-12-18T00:00:00Z" };
    const result = filterExpiredCourtGamePosts([live, ended, regular], endsAtMs + MIN);
    expect(result).toEqual([live, regular]);
    expect(filterExpiredCourtGamePosts(null)).toEqual([]);
  });

  test("msUntilNextCourtGameExpiry returns the nearest pending end", () => {
    const now = endsAtMs - 30 * MIN;
    const soon = courtPost({ endsAtMs });
    const later = courtPost({ endsAtMs: endsAtMs + 60 * MIN });
    const ended = courtPost({ endsAtMs: now - MIN });
    expect(msUntilNextCourtGameExpiry([later, ended, soon], now)).toBe(30 * MIN);
    expect(msUntilNextCourtGameExpiry([ended], now)).toBeNull();
    expect(msUntilNextCourtGameExpiry([], now)).toBeNull();
  });
});

describe("courtGamePostFormat host status (Match Full / Private)", () => {
  const endsAtMs = Date.UTC(2026, 11, 18, 15, 0);
  const before = endsAtMs - 60 * MIN;

  test("new posts are open", () => {
    const post = courtPost({ endsAtMs });
    expect(getCourtGamePostStatus(post.content)).toBe(COURT_GAME_STATUS.OPEN);
    expect(isCourtGamePostClosed(post)).toBe(false);
  });

  test("marking full hides the post and reopening shows the same post again", () => {
    const post = courtPost({ endsAtMs });
    const full = { ...post, content: setCourtGamePostStatus(post.content, COURT_GAME_STATUS.FULL) };
    expect(getCourtGamePostStatus(full.content)).toBe(COURT_GAME_STATUS.FULL);
    expect(isCourtGamePostHidden(full, before)).toBe(true);
    expect(filterVisibleCourtGamePosts([full], before)).toEqual([]);

    const reopened = {
      ...full,
      content: setCourtGamePostStatus(full.content, COURT_GAME_STATUS.OPEN),
    };
    expect(reopened.content).toBe(post.content);
    expect(isCourtGamePostHidden(reopened, before)).toBe(false);
    expect(filterVisibleCourtGamePosts([reopened], before)).toEqual([reopened]);
  });

  test("status changes keep every other field and the description", () => {
    const post = courtPost({ endsAtMs });
    const priv = setCourtGamePostStatus(post.content, COURT_GAME_STATUS.PRIVATE);
    const again = setCourtGamePostStatus(priv, COURT_GAME_STATUS.FULL);
    expect(again.match(/Status:/g)).toHaveLength(1);
    const parsed = parseCourtGamePostContent(again);
    expect(parsed).toMatchObject({
      status: COURT_GAME_STATUS.FULL,
      endsAtMs,
      playersGoing: 2,
      playersNeeded: 4,
      description: "Bring your own racket",
    });
  });

  test("Status line is hidden from display text", () => {
    const content = setCourtGamePostStatus(courtPost({ endsAtMs }).content, COURT_GAME_STATUS.FULL);
    expect(stripCourtGameMetaLines(content)).not.toMatch(/Status:/);
  });

  test("unknown status values and regular posts are treated as open", () => {
    const content = `${courtPost({ endsAtMs }).content.split("\n\n")[0]}\nStatus: weird`;
    expect(getCourtGamePostStatus(content)).toBe(COURT_GAME_STATUS.OPEN);
    expect(setCourtGamePostStatus("Just a post", COURT_GAME_STATUS.FULL)).toBe("Just a post");
    expect(isCourtGamePostClosed({ content: "Just a post" })).toBe(false);
  });

  test("a closed post still counts as expired once the slot ends", () => {
    const post = courtPost({ endsAtMs });
    const full = { ...post, content: setCourtGamePostStatus(post.content, COURT_GAME_STATUS.FULL) };
    expect(isCourtGamePostExpired(full, endsAtMs)).toBe(true);
    expect(filterExpiredCourtGamePosts([full], before)).toEqual([full]);
  });

  test("courtGameStatusFor: private wins over full", () => {
    expect(courtGameStatusFor({})).toBe(COURT_GAME_STATUS.OPEN);
    expect(courtGameStatusFor({ matchFull: true })).toBe(COURT_GAME_STATUS.FULL);
    expect(courtGameStatusFor({ isPrivate: true })).toBe(COURT_GAME_STATUS.PRIVATE);
    expect(courtGameStatusFor({ isPrivate: true, matchFull: true })).toBe(
      COURT_GAME_STATUS.PRIVATE,
    );
  });
});

describe("inferCourtGameEndMs (posts without an Ends line)", () => {
  const createdAt = new Date(2026, 11, 18, 10, 0).toISOString();

  test("reads the end time from the When line in local time", () => {
    expect(
      inferCourtGameEndMs({ when: "18th Dec, Fri · 7:30 PM - 8:30 PM", createdAt }),
    ).toBe(new Date(2026, 11, 18, 20, 30).getTime());
  });

  test("a slot ending at midnight ends on the next day", () => {
    expect(
      inferCourtGameEndMs({ when: "18th Dec, Fri · 11:00 PM - 12:00 AM", createdAt }),
    ).toBe(new Date(2026, 11, 19, 0, 0).getTime());
  });

  test("12 PM is noon and 12 AM start is midnight", () => {
    expect(
      inferCourtGameEndMs({ when: "18th Dec, Fri · 11:00 AM - 12:00 PM", createdAt }),
    ).toBe(new Date(2026, 11, 18, 12, 0).getTime());
    expect(
      inferCourtGameEndMs({ when: "18th Dec, Fri · 12:00 AM - 1:00 AM", createdAt }),
    ).toBe(new Date(2026, 11, 18, 1, 0).getTime());
  });

  test("a January game posted in December rolls into next year", () => {
    expect(
      inferCourtGameEndMs({
        when: "2nd Jan, Sat · 6:00 AM - 7:00 AM",
        createdAt: new Date(2026, 11, 30, 9, 0).toISOString(),
      }),
    ).toBe(new Date(2027, 0, 2, 7, 0).getTime());
  });

  test("a game posted just after midnight for the previous day stays in that year", () => {
    expect(
      inferCourtGameEndMs({
        when: "18th Dec, Fri · 11:00 PM - 12:00 AM",
        createdAt: new Date(2026, 11, 19, 0, 10).toISOString(),
      }),
    ).toBe(new Date(2026, 11, 19, 0, 0).getTime());
  });

  test("returns null for missing or invalid input", () => {
    expect(inferCourtGameEndMs({ when: "", createdAt })).toBeNull();
    expect(inferCourtGameEndMs({ when: "18th Dec, Fri", createdAt })).toBeNull();
    expect(inferCourtGameEndMs({ when: "18th Dec · 7:30 PM - 8:30 PM", createdAt: "bad" })).toBeNull();
    expect(inferCourtGameEndMs({ when: "31st Feb · 7:30 PM - 8:30 PM", createdAt })).toBeNull();
    expect(inferCourtGameEndMs({ when: "18th Dec · 13:30 PM - 8:30 PM", createdAt })).toBeNull();
  });

  test("legacy posts expire from the When line", () => {
    const legacy = courtPost({ endsAtMs: null, createdAt });
    const end = new Date(2026, 11, 18, 20, 30).getTime();
    expect(getCourtGamePostEndMs(legacy)).toBe(end);
    expect(isCourtGamePostExpired(legacy, end - 1)).toBe(false);
    expect(isCourtGamePostExpired(legacy, end)).toBe(true);
  });

  test("legacy posts whose end cannot be worked out stay visible", () => {
    const post = courtPost({ endsAtMs: null, when: "Someday · soon", createdAt });
    expect(isCourtGamePostExpired(post, Date.UTC(2035, 0, 1))).toBe(false);
  });
});

describe("booking ref (shared group chat id)", () => {
  const base = {
    sport: "Badminton",
    venueName: "Smash Arena",
    courtName: "Court 2",
    dateDisplay: "18th Dec, Fri",
    timeRange: "7:30 PM - 8:30 PM",
    playersNeeded: 2,
    description: "Bring a racket",
  };

  test("is written, parsed and hidden from display", () => {
    const content = buildCourtGamePostContent({ ...base, bookingRef: "bk_123-A" });
    expect(parseCourtGamePostContent(content).bookingRef).toBe("bk_123-A");
    expect(stripCourtGameMetaLines(content)).not.toContain("Ref:");
    expect(stripCourtGameMetaLines(content)).toContain("Bring a racket");
  });

  test("unsafe characters are dropped and missing ref stays empty", () => {
    const content = buildCourtGamePostContent({ ...base, bookingRef: "bk/1?x=<2>" });
    expect(parseCourtGamePostContent(content).bookingRef).toBe("bk1x2");
    expect(parseCourtGamePostContent(buildCourtGamePostContent(base)).bookingRef).toBe("");
  });

  test("backfills older posts once and keeps the rest of the post", () => {
    const legacy = buildCourtGamePostContent(base);
    const once = setCourtGamePostRef(legacy, "bk9");
    const twice = setCourtGamePostRef(once, "bk9");
    expect(twice).toBe(once);
    expect(parseCourtGamePostContent(once)).toMatchObject({
      bookingRef: "bk9",
      description: "Bring a racket",
      playersNeeded: 2,
    });
    expect(setCourtGamePostRef("hello", "bk9")).toBe("hello");
  });

  test("survives status changes", () => {
    const content = buildCourtGamePostContent({ ...base, bookingRef: "bk9" });
    const full = setCourtGamePostStatus(content, COURT_GAME_STATUS.FULL);
    expect(parseCourtGamePostContent(full)).toMatchObject({ bookingRef: "bk9", status: "full" });
    const bumped = setCourtGamePostGoing(content, 2).content;
    expect(parseCourtGamePostContent(bumped)).toMatchObject({ bookingRef: "bk9", playersGoing: 2 });
  });
});
