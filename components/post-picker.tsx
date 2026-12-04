"use client";

/* eslint-disable @next/next/no-img-element */

/**
 * Post Picker
 *
 * Grid of Instagram post thumbnails, selectable.
 * Fetches from /api/instagram/posts.
 */

import { useEffect, useState } from "react";
import { readCache, writeCache } from "@/lib/client-cache";
import {
  isInstagramReel,
  matchesInstagramMediaFilter,
  type InstagramMediaFilter,
} from "@/lib/instagram-media-filter";

interface InstagramPost {
  id: string;
  caption?: string;
  media_type: string;
  media_product_type?: string;
  is_shared_to_feed?: boolean;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp: string;
}

interface PostPickerProps {
  selectedPostId: string | null;
  instagramAccountId?: string | null;
  /** postId -> name of the campaign already using it. Flagged in the grid. */
  usedPostIds?: Record<string, string>;
  onSelect: (
    postId: string,
    postUrl?: string,
    thumbUrl?: string,
    caption?: string
  ) => void;
}

export default function PostPicker({
  selectedPostId,
  instagramAccountId,
  usedPostIds,
  onSelect,
}: PostPickerProps) {
  const [posts, setPosts] = useState<InstagramPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState<InstagramMediaFilter>("all");
  // The post currently hovered — its video (if it's a reel) plays a preview.
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (instagramAccountId) {
      params.set("instagramAccountId", instagramAccountId);
    }
    // Load the full library so older posts/reels are selectable, not just the
    // most recent page.
    params.set("all", "true");

    // Show the cached library instantly (stale-while-revalidate), then refresh.
    const cacheKey = `ig-posts:v2:${instagramAccountId ?? "default"}`;
    const cached = readCache<InstagramPost[]>(cacheKey, 15 * 60 * 1000);
    // Hydrating state from cache is a legitimate effect use here.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (cached.data) {
      setPosts(cached.data);
      setLoading(false);
    }
    /* eslint-enable react-hooks/set-state-in-effect */

    fetch(`/api/instagram/posts${params.size ? `?${params}` : ""}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) {
          setPosts(data.data);
          writeCache(cacheKey, data.data);
        } else if (!cached.data) {
          setError(data.error ?? "Failed to load posts");
        }
      })
      .catch(() => {
        if (!cancelled && !cached.data) setError("Failed to load posts");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [instagramAccountId]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 min-[460px]:grid-cols-3 gap-2">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="aspect-square rounded bg-surface" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted">{error}</p>
        <p className="text-xs text-zinc-500 mt-1">Connect your Instagram account first</p>
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted">No posts found</p>
      </div>
    );
  }

  const filteredPosts = posts.filter((post) => {
    return matchesInstagramMediaFilter(post, mediaFilter);
  });
  const visible = query.trim()
    ? filteredPosts.filter((p) =>
        (p.caption ?? "").toLowerCase().includes(query.trim().toLowerCase())
      )
    : filteredPosts;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your posts by caption…"
          className="min-w-0 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-zinc-500 focus:border-accent/40 focus:outline-none"
        />
        <span className="shrink-0 text-xs text-muted" aria-live="polite">
          {visible.length} / {posts.length}
        </span>
      </div>
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <label htmlFor="post-picker-filter" className="shrink-0 text-xs font-medium text-muted">
          Show media
        </label>
        <select
          id="post-picker-filter"
          value={mediaFilter}
          onChange={(event) => setMediaFilter(event.target.value as InstagramMediaFilter)}
          className="w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground sm:w-auto"
        >
          <option value="all">All posts and reels</option>
          <option value="regular">Regular posts and feed reels</option>
          <option value="trial">Trial / reels-only videos</option>
          <option value="posts">Posts only</option>
          <option value="reels">All reels and videos</option>
          <option value="unclassified">Reels with unknown feed status</option>
        </select>
      </div>
      {mediaFilter === "trial" && (
        <p className="rounded-md bg-surface px-3 py-2 text-xs leading-5 text-muted">
          Instagram does not identify Trial Reels separately in this media list. This view uses “not shared to feed” as a best-effort signal; it may also include regular Reels posted only to the Reels tab.
        </p>
      )}
      {visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">
          No posts match &ldquo;{query}&rdquo;
        </p>
      ) : (
        <>
          {usedPostIds && Object.keys(usedPostIds).length > 0 && (
            <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted">
              <span className="inline-block h-2.5 w-2.5 rounded-sm border border-warning/50" />
              Already used
            </p>
          )}
          <div className="grid grid-cols-2 min-[460px]:grid-cols-3 gap-2 max-h-[min(55vh,420px)] overflow-y-auto overscroll-contain p-1">
            {visible.map((post) => {
              const isSelected = selectedPostId === post.id;
              const usedByName = usedPostIds?.[post.id];
              const isUsed = Boolean(usedByName) && !isSelected;
              const thumb = post.thumbnail_url ?? post.media_url;
              const isVideo = isInstagramReel(post);
              const showVideo =
                isVideo && hoveredId === post.id && Boolean(post.media_url);
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onSelect(post.id, post.permalink, thumb, post.caption)}
                  onMouseEnter={() => setHoveredId(post.id)}
                  onMouseLeave={() =>
                    setHoveredId((cur) => (cur === post.id ? null : cur))
                  }
                  aria-pressed={isSelected}
                  title={isUsed ? `Already used by "${usedByName}"` : undefined}
                  className={`relative aspect-square min-w-0 overflow-hidden rounded-lg border-2 ${
                    isSelected
                      ? "border-accent"
                      : isUsed
                        ? "border-warning/40 hover:border-warning/60"
                        : "border-border hover:border-border-hover"
                  }`}
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={post.caption?.slice(0, 50) ?? "Instagram post"}
                      className={`h-full w-full object-cover ${isUsed ? "opacity-75" : ""}`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-surface">
                      <span className="text-xs text-muted">No image</span>
                    </div>
                  )}
                  {showVideo && (
                    <video
                      src={post.media_url}
                      poster={thumb}
                      autoPlay
                      muted
                      loop
                      playsInline
                      preload="none"
                      className={`absolute inset-0 h-full w-full object-cover ${
                        isUsed ? "opacity-60" : ""
                      }`}
                    />
                  )}
                  {isSelected && (
                    <span className="absolute inset-x-0 bottom-0 bg-accent py-1 text-xs text-white">
                      Selected
                    </span>
                  )}
                  {!isSelected && isInstagramReel(post) && (
                    <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-1 text-[10px] font-medium text-white">
                      {post.is_shared_to_feed === false
                        ? "Trial / reels-only"
                        : post.is_shared_to_feed === true
                          ? "Regular Reel"
                          : "Reel"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
