export type CommentTriggerScope = { postId: string | null; matchAnyPost: boolean; pendingNextReel: boolean; };
export type DmTriggerScope = CommentTriggerScope & { dmTriggerEnabled: boolean; };
export type InstagramFeedMedia = { id: string; timestamp: string; permalink?: string | null; };
export function hasCommentTrigger(scope: CommentTriggerScope): boolean { return Boolean(scope.postId || scope.matchAnyPost || scope.pendingNextReel); }
export function isGeneralDmTrigger(scope: DmTriggerScope): boolean { return scope.dmTriggerEnabled && !scope.postId && !scope.matchAnyPost && !scope.pendingNextReel; }
export function matchesCommentTrigger(scope: CommentTriggerScope, mediaId: string): boolean { if (scope.pendingNextReel) return false; return scope.matchAnyPost || scope.postId === mediaId; }
export function findNextPostOrReel<T extends InstagramFeedMedia>(media: T[], after: Date): T | null { return media.filter(item => { const timestamp = new Date(item.timestamp).getTime(); return Number.isFinite(timestamp) && timestamp > after.getTime(); }).sort((a,b)=>new Date(a.timestamp).getTime()-new Date(b.timestamp).getTime())[0] ?? null; }
