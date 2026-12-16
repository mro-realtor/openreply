import { describe, expect, it } from "vitest";
import { matchesInstagramMediaFilter } from "../lib/instagram-media-filter";

describe("Instagram post picker media filters", () => {
  const post = { media_type: "IMAGE" };
  const regularReel = { media_type: "VIDEO", is_shared_to_feed: true };
  const trialCandidate = { media_type: "VIDEO", is_shared_to_feed: false };
  const unknownReel = { media_type: "VIDEO" };

  it("keeps feed posts and feed reels in the regular view", () => {
    expect(matchesInstagramMediaFilter(post, "regular")).toBe(true);
    expect(matchesInstagramMediaFilter(regularReel, "regular")).toBe(true);
    expect(matchesInstagramMediaFilter(trialCandidate, "regular")).toBe(false);
  });

  it("separates reels not shared to feed from regular feed media", () => {
    expect(matchesInstagramMediaFilter(trialCandidate, "trial")).toBe(true);
    expect(matchesInstagramMediaFilter(regularReel, "trial")).toBe(false);
    expect(matchesInstagramMediaFilter(post, "trial")).toBe(false);
  });

  it("keeps media with missing feed status visible in the unknown filter", () => {
    expect(matchesInstagramMediaFilter(unknownReel, "unclassified")).toBe(true);
    expect(matchesInstagramMediaFilter(regularReel, "unclassified")).toBe(false);
  });
});
