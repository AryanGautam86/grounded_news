// Server-side data access for the reader pages. Cached for 60 s (news refreshes
// every 10 min), so a burst of visitors costs the API one request a minute.
import { cacheLife } from "next/cache";

export const API_URL = process.env.API_URL ?? "https://grounded-news-api.vercel.app";

export type Bullet = { text: string; citations: number[] };
export type Status = "verified" | "repaired" | "unverified" | "pending";

export type StorySummary = {
  id: string;
  headline: string;
  bullets: Bullet[];
  topic: string | null;
  status: Status;
  source_count: number;
  has_x: boolean;
  first_seen_at: string;
  last_published_at: string;
  summarized_at: string | null;
  score: number;
  outlets: string[];
  lead_url: string;
  lead_outlet: string;
};

export type Article = {
  id: number;
  outlet: string;
  title: string;
  url: string;
  author: string | null;
  published_at: string;
  kind: "x" | "rss" | "gnews" | "hn";
  excerpt: string | null;
};

export type CheckFailure = { code: string; where: string; message: string };
export type CheckAttempt = { ok: boolean; failures?: CheckFailure[]; error?: string };

export type StoryDetail = {
  story: Omit<StorySummary, "outlets" | "lead_url" | "lead_outlet" | "score"> & {
    check_report: { attempts: CheckAttempt[]; calls: number; tokens: number; ms: number } | null;
  };
  citations: Record<string, Article | null>;
  articles: Article[];
};

export type PipelineStatus = {
  last_run: { id: number; status: string; finished_at: string; new_articles: number } | null;
  live_stories: number;
  articles_24h: number;
  runs_last_hour: number;
  sources_ok: number;
  sources_total: number;
};

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

export async function getStories(topic?: string, q?: string) {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const params = new URLSearchParams({ limit: "100" });   // API maximum; leaves room for the X section
  if (topic) params.set("topic", topic);
  if (q) params.set("q", q);
  return getJSON<{ stories: StorySummary[]; topics: string[] }>(`/api/stories?${params}`);
}

export async function getStory(id: string): Promise<StoryDetail | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const res = await fetch(`${API_URL}/api/stories/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`story ${id} -> ${res.status}`);
  return res.json();
}

export async function getStatus() {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 300 });
  return getJSON<PipelineStatus>("/api/status");
}
