import { describe, expect, it } from "vitest";
import { findNextPostOrReel, isGeneralDmTrigger, matchesCommentTrigger } from "../lib/automation-triggers";

describe("automation trigger scopes", () => {
  it("matches a specific comment trigger only on its selected media", () => {
    const scope = { postId: "post_1", matchAnyPost: false, pendingNextReel: false };
    expect(matchesCommentTrigger(scope, "post_1")).toBe(true);
    expect(matchesCommentTrigger(scope, "post_2")).toBe(false);
  });

  it("matches any-post comments only when all-post scope is explicitly enabled", () => {
    const scope = { postId: null, matchAnyPost: true, pendingNextReel: false };
    expect(matchesCommentTrigger(scope, "post_1")).toBe(true);
    expect(matchesCommentTrigger(scope, "reel_1")).toBe(true);
  });

  it("keeps a next-post trigger inactive until it is bound to media", () => {
    const scope = { postId: null, matchAnyPost: false, pendingNextReel: true };
    expect(matchesCommentTrigger(scope, "new_post")).toBe(false);
  });

  it("allows general DM matching only when no post/reel scope exists", () => {
    expect(isGeneralDmTrigger({ dmTriggerEnabled: true, postId: null, matchAnyPost: false, pendingNextReel: false })).toBe(true);
    expect(isGeneralDmTrigger({ dmTriggerEnabled: true, postId: "post_1", matchAnyPost: false, pendingNextReel: false })).toBe(false);
  });

  it("binds the earliest feed media published after activation", () => {
    const next = findNextPostOrReel([
      { id: "later", timestamp: "2026-12-02T12:00:00Z" },
      { id: "before", timestamp: "2026-12-01T12:00:00Z" },
      { id: "earliest", timestamp: "2026-12-02T09:00:00Z" },
    ], new Date("2026-12-02T08:00:00Z"));
    expect(next?.id).toBe("earliest");
  });
});
