// Typed client for the FastAPI backend (docs/FRD.md section 9).
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Citation = number;
export type Bullet = { text: string; citations: Citation[] };
export type StorySummary = {
  id: string;
  headline: string;
  bullets: Bullet[];
  topic: string | null;
  status: "verified" | "repaired" | "unverified" | "pending";
  source_count: number;
  updated_at: string;
};

export async function getJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, init);
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}
