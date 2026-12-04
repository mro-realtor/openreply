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
  const [showAll, setShowAll] = useState(false);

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

  useEffect(() => {
    if (!showAll) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowAll(false);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAll]);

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

  const selectPost = (post: InstagramPost) => {
    const thumb = post.thumbnail_url ?? post.media_url;
    onSelect(post.id, post.permalink, thumb, post.caption);
    setShowAll(false);
  };

  const selectedPost = posts.find((post) => post.id === selectedPostId);
  const previewPosts = selectedPost
    ? [selectedPost, ...visible.filter((post) => post.id !== selectedPost.id)].slice(0, 4)
    : visible.slice(0, 4);

  const renderPost = (post: InstagramPost, inGallery = false) => {
    const isSelected = selectedPostId === post.id;
    const usedByName = usedPostIds?.[post.id];
    const isUsed = Boolean(usedByName) && !isSelected;
    const thumb = post.thumbnail_url ?? post.media_url;
    const isVideo = isInstagramReel(post);
    const showVideo = inGallery && isVideo && hoveredId === post.id && Boolean(post.media_url);
    const accessibleName = (post.caption?.trim() || (isVideo ? "Instagram reel" : "Instagram post"))
      + (isSelected ? ", selected" : "")
      + (isUsed && usedByName ? ", already used by " + usedByName : "");
    const date = new Date(post.timestamp);
    const dateLabel = Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleDateString(undefined, { month: "short", year: "numeric" });

    return (
      <button
        key={post.id}
        type="button"
        onClick={() => selectPost(post)}
        onMouseEnter={() => inGallery && setHoveredId(post.id)}
        onMouseLeave={() => inGallery && setHoveredId((current) => current === post.id ? null : current)}
        aria-label={accessibleName}
        aria-pressed={isSelected}
        title={isUsed && usedByName ? "Already used by " + usedByName : undefined}
        className={inGallery
          ? "group min-w-0 overflow-hidden rounded-xl border bg-surface text-left transition-colors " + (isSelected ? "border-accent ring-2 ring-accent/30" : isUsed ? "border-warning/40 hover:border-warning/70" : "border-border hover:border-accent/50")
          : "relative aspect-square min-w-0 overflow-hidden rounded-lg border-2 bg-surface transition-colors " + (isSelected ? "border-accent" : isUsed ? "border-warning/40 hover:border-warning/70" : "border-border hover:border-accent/50")
        }
      >
        <div className="relative aspect-square overflow-hidden">
          {thumb ? (
            <img
              src={thumb}
              alt=""
              className={"h-full w-full object-cover transition-transform duration-200 " + (inGallery ? "group-hover:scale-[1.02] " : "") + (isUsed ? "opacity-75" : "")}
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
              className={"absolute inset-0 h-full w-full object-cover " + (isUsed ? "opacity-60" : "")}
            />
          )}
          {isSelected && (
            <span
              aria-hidden="true"
              className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white shadow"
            >
              <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4">
                <path d="m5 10 3.2 3.2L15 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </div>
        {inGallery && (
          <div className="space-y-1 px-3 py-2.5">
            <p className="line-clamp-2 min-h-10 text-sm text-foreground">
              {post.caption?.trim() || "Instagram post"}
            </p>
            {dateLabel && <p className="text-xs text-muted">{dateLabel}</p>}
          </div>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-2.5">
      {visible.length === 0 ? (
        <p className="text-sm text-muted">No posts or reels found.</p>
      ) : (
        <>
          <div className="grid max-w-[22rem] grid-cols-4 gap-2">
            {previewPosts.map((post) => renderPost(post))}
          </div>
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="text-sm font-medium text-accent hover:underline"
          >
            Show All <span className="text-muted">({visible.length})</span>
          </button>
        </>
      )}

      {showAll && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowAll(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="post-picker-dialog-title"
            className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
          >
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-6">
              <h2 id="post-picker-dialog-title" className="text-lg font-semibold text-foreground sm:text-xl">
                Pick a post or reel to automate
              </h2>
              <button
                type="button"
                onClick={() => setShowAll(false)}
                aria-label="Close post picker"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-foreground"
              >
                <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5">
                  <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </header>

            <div className="shrink-0 space-y-3 border-b border-border bg-background px-4 py-3 sm:px-6">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search posts and reels by caption…"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-foreground placeholder:text-zinc-500 focus:border-accent/40 focus:outline-none"
                />
                <select
                  aria-label="Filter posts and reels"
                  value={mediaFilter}
                  onChange={(event) => setMediaFilter(event.target.value as InstagramMediaFilter)}
                  className="w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-foreground sm:w-auto sm:min-w-64"
                >
                  <option value="all">All posts and reels</option>
                  <option value="regular">Regular posts and feed reels</option>
                  <option value="trial">Trial / reels-only candidates</option>
                  <option value="posts">Posts only</option>
                  <option value="reels">All reels and videos</option>
                  <option value="unclassified">Reels with unknown feed status</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted">{visible.length} of {posts.length} posts and reels</p>
                {usedPostIds && Object.keys(usedPostIds).length > 0 && (
                  <p className="shrink-0 text-xs text-muted">Outlined items are already used</p>
                )}
              </div>
              {mediaFilter === "trial" && (
                <p className="rounded-md bg-surface px-3 py-2 text-xs leading-5 text-muted">
                  Meta does not mark Trial Reels directly. Reels-only status is a best-effort filter.
                </p>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              {visible.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">
                  No posts match “{query}”.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                  {visible.map((post) => renderPost(post, true))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
