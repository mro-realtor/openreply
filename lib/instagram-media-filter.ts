export interface FilterableInstagramMedia {
  media_type: string;
  media_product_type?: string;
  is_shared_to_feed?: boolean;
}

export type InstagramMediaFilter =
  | "all"
  | "regular"
  | "trial"
  | "posts"
  | "reels"
  | "unclassified";

export function isInstagramReel(media: FilterableInstagramMedia) {
  return media.media_product_type === "REELS" || media.media_type === "VIDEO";
}

export function matchesInstagramMediaFilter(
  media: FilterableInstagramMedia,
  filter: InstagramMediaFilter
) {
  const reel = isInstagramReel(media);
  if (filter === "all") return true;
  if (filter === "posts") return !reel;
  if (filter === "reels") return reel;
  if (filter === "regular") {
    return !reel || media.is_shared_to_feed === true;
  }
  if (filter === "trial") {
    return reel && media.is_shared_to_feed === false;
  }
  return reel && media.is_shared_to_feed === undefined;
}
