import type { Reel, SceneMedia } from "@reellm/core";

export interface CitationRef {
  sourceId: string;
  sourceName: string;
  page: number;
}

/** One reel as the feed returns it (only 'ready' reels are ever sent). */
export interface FeedReel {
  id: string;
  kind: Reel["kind"];
  position: number;
  total: number;
  topicId: string;
  topicTitle: string;
  sourceId: string;
  /** Reels in this series hidden because they failed checks ("1 reel skipped"). */
  skippedInSeries: number;
  script: Reel;
  media: SceneMedia[];
  citations: Record<string, CitationRef>;
  attempt: { chosenIndex: number; correct: boolean } | null;
}

export interface FeedPage {
  reels: FeedReel[];
  nextCursor: string | null;
}
