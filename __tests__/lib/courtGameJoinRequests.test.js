import { describe, expect, test } from "@jest/globals";
import {
  buildHostRetireReply,
  buildJoinDecisionReply,
  buildJoinRequestComment,
  buildRetireReply,
  extractJoinRequests,
  formatRequestAgo,
  hostRetireFromReplies,
  joinDecisionFromReplies,
  parseHostRetireReply,
  parseJoinRequestComment,
  parseRetireReply,
  retireFromReplies,
} from "@/lib/courtGameJoinRequests";
import {
  buildCourtGamePostContent,
  parseCourtGamePostContent,
  setCourtGamePostGoing,
} from "@/lib/courtGamePostFormat";

const HOST = "host-1";

function request(id, authorId, skill, createdAt, extra = {}) {
  return {
    _id: id,
    authorId,
    authorName: `Player ${authorId}`,
    authorAvatar: `https://img/${authorId}.png`,
    content: buildJoinRequestComment("Badminton", skill),
    createdAt,
    replies: [],
    ...extra,
  };
}

describe("join request comments", () => {
  test("round-trips sport and skill", () => {
    const text = buildJoinRequestComment("Pickleball", "Intermediate");
    expect(parseJoinRequestComment(text)).toEqual({ sport: "Pickleball", skill: "Intermediate" });
  });

  test("ignores ordinary comments and queries", () => {
    expect(parseJoinRequestComment("Nice game!")).toBeNull();
    expect(parseJoinRequestComment("Query: what time?")).toBeNull();
    expect(parseJoinRequestComment("")).toBeNull();
  });

  test("decision replies are recognised only from the host", () => {
    const accepted = { authorId: HOST, content: buildJoinDecisionReply("Asha", true) };
    const declined = { authorId: HOST, content: buildJoinDecisionReply("Asha", false) };
    const fake = { authorId: "someone", content: buildJoinDecisionReply("Asha", true) };
    expect(joinDecisionFromReplies([accepted], HOST)).toBe("accepted");
    expect(joinDecisionFromReplies([declined], HOST)).toBe("declined");
    expect(joinDecisionFromReplies([fake], HOST)).toBeNull();
    expect(joinDecisionFromReplies([accepted, declined], HOST)).toBe("declined");
  });
});

describe("extractJoinRequests", () => {
  test("lists pending requests newest first and skips non-requests and the host", () => {
    const list = extractJoinRequests(
      [
        request("c1", "u1", "Beginner", "2026-12-18T10:00:00Z"),
        { _id: "c2", authorId: "u2", content: "Query: parking?", createdAt: "2026-12-18T10:05:00Z" },
        request("c3", "u3", "Advanced", "2026-12-18T11:00:00Z"),
        request("c4", HOST, "Amateur", "2026-12-18T12:00:00Z"),
      ],
      { hostId: HOST },
    );
    expect(list.map((r) => r.id)).toEqual(["c3", "c1"]);
    expect(list[0]).toMatchObject({
      authorId: "u3",
      name: "Player u3",
      skill: "Advanced",
      decision: null,
    });
  });

  test("keeps only a player's latest request", () => {
    const list = extractJoinRequests(
      [
        request("old", "u1", "Beginner", "2026-12-18T10:00:00Z"),
        request("new", "u1", "Amateur", "2026-12-18T10:30:00Z"),
      ],
      { hostId: HOST },
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "new", skill: "Amateur" });
  });

  test("uses the host's reply, falling back to the local decision", () => {
    const list = extractJoinRequests(
      [
        request("c1", "u1", "Beginner", "2026-12-18T10:00:00Z", {
          replies: [{ authorId: HOST, content: buildJoinDecisionReply("u1", true) }],
        }),
        request("c2", "u2", "Beginner", "2026-12-18T10:01:00Z"),
        request("c3", "u3", "Beginner", "2026-12-18T10:02:00Z"),
      ],
      { hostId: HOST, localDecisions: { c2: "declined" } },
    );
    const byId = Object.fromEntries(list.map((r) => [r.id, r.decision]));
    expect(byId).toEqual({ c1: "accepted", c2: "declined", c3: null });
  });

  test("handles empty input", () => {
    expect(extractJoinRequests(null)).toEqual([]);
    expect(extractJoinRequests([])).toEqual([]);
  });
});

describe("setCourtGamePostGoing", () => {
  const content = buildCourtGamePostContent({
    sport: "Badminton",
    venueName: "Smash Arena",
    dateDisplay: "18th Dec, Fri",
    timeRange: "7:30 PM - 8:30 PM",
    playersGoing: 1,
    playersNeeded: 3,
    description: "Bring a racket",
  });

  test("bumps going and lowers players needed, keeping the total", () => {
    const { content: next, going, total } = setCourtGamePostGoing(content, 2);
    expect({ going, total }).toEqual({ going: 2, total: 4 });
    expect(parseCourtGamePostContent(next)).toMatchObject({
      playersGoing: 2,
      totalPlayers: 4,
      playersNeeded: 2,
      description: "Bring a racket",
    });
  });

  test("filling every spot leaves 0 needed and never exceeds the total", () => {
    const { content: next, going } = setCourtGamePostGoing(content, 9);
    expect(going).toBe(4);
    expect(parseCourtGamePostContent(next)).toMatchObject({ playersGoing: 4, playersNeeded: 0 });
  });

  test("non court-game text is unchanged", () => {
    expect(setCourtGamePostGoing("hello", 3).content).toBe("hello");
  });
});

describe("formatRequestAgo", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  test("formats minutes, hours and days", () => {
    expect(formatRequestAgo("2026-12-18T11:59:40Z", now)).toBe("Just now");
    expect(formatRequestAgo("2026-12-18T11:45:00Z", now)).toBe("15m ago");
    expect(formatRequestAgo("2026-12-18T09:00:00Z", now)).toBe("3h ago");
    expect(formatRequestAgo("2026-12-16T12:00:00Z", now)).toBe("2d ago");
    expect(formatRequestAgo("bad", now)).toBe("");
  });
});

describe("retiring from a joined game", () => {
  test("retire reply carries the optional note, trimmed and capped", () => {
    expect(buildRetireReply("")).toBe("🚪 Retired");
    expect(buildRetireReply("   ")).toBe("🚪 Retired");
    expect(buildRetireReply("  Hurt my\n ankle ")).toBe("🚪 Retired — Hurt my ankle");
    expect(buildRetireReply("x".repeat(400)).length).toBe("🚪 Retired — ".length + 280);
  });

  test("parses with and without a note, ignores other replies", () => {
    expect(parseRetireReply(buildRetireReply("Work came up"))).toEqual({ note: "Work came up" });
    expect(parseRetireReply(buildRetireReply())).toEqual({ note: "" });
    expect(parseRetireReply(buildJoinDecisionReply("Sam", true))).toBeNull();
  });

  test("only the requester's own retire reply counts", () => {
    const replies = [
      { authorId: HOST, content: buildRetireReply("fake"), createdAt: "2026-12-18T10:00:00Z" },
      { authorId: "p1", content: buildRetireReply("Sick"), createdAt: "2026-12-18T11:00:00Z" },
    ];
    expect(retireFromReplies(replies, "p1")).toEqual({
      note: "Sick",
      createdAt: "2026-12-18T11:00:00Z",
    });
    expect(retireFromReplies(replies.slice(0, 1), "p1")).toBeNull();
  });

  test("extractJoinRequests marks retired players and keeps their note", () => {
    const comments = [
      request("c1", "p1", "Advanced", "2026-12-18T09:00:00Z", {
        replies: [
          { authorId: HOST, content: buildJoinDecisionReply("Player p1", true), createdAt: "2026-12-18T09:05:00Z" },
          { authorId: "p1", content: buildRetireReply("Can't make it"), createdAt: "2026-12-18T10:00:00Z" },
        ],
      }),
      request("c2", "p2", "Beginner", "2026-12-18T09:10:00Z", {
        replies: [
          { authorId: HOST, content: buildJoinDecisionReply("Player p2", true), createdAt: "2026-12-18T09:15:00Z" },
        ],
      }),
    ];
    const [p1, p2] = extractJoinRequests(comments, { hostId: HOST }).sort((a, b) =>
      a.authorId.localeCompare(b.authorId),
    );
    expect(p1).toMatchObject({ decision: "accepted", retired: { note: "Can't make it" } });
    expect(p2).toMatchObject({ decision: "accepted", retired: null });
  });

  test("host retiring a player carries optional note and clears if host adds them back", () => {
    expect(buildHostRetireReply("")).toBe("🚫 Retired by host");
    expect(buildHostRetireReply("  Slot changed  ")).toBe("🚫 Retired by host — Slot changed");
    expect(parseHostRetireReply(buildHostRetireReply("Slot changed"))).toEqual({
      note: "Slot changed",
    });
    expect(parseHostRetireReply(buildHostRetireReply())).toEqual({ note: "" });
    expect(parseHostRetireReply(buildRetireReply("bye"))).toBeNull();

    const retiredReplies = [
      { authorId: HOST, content: buildJoinDecisionReply("Sam", true), createdAt: "2026-12-18T09:00:00Z" },
      { authorId: "p1", content: buildHostRetireReply("spoof"), createdAt: "2026-12-18T09:30:00Z" },
      { authorId: HOST, content: buildHostRetireReply("Court rained out"), createdAt: "2026-12-18T10:00:00Z" },
    ];
    expect(hostRetireFromReplies(retiredReplies, HOST)).toEqual({
      note: "Court rained out",
      createdAt: "2026-12-18T10:00:00Z",
    });

    const restoredReplies = [
      ...retiredReplies,
      { authorId: HOST, content: buildJoinDecisionReply("Sam", true), createdAt: "2026-12-18T11:00:00Z" },
    ];
    expect(hostRetireFromReplies(restoredReplies, HOST)).toBeNull();
  });
});
