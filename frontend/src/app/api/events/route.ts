// Forwards analytics batches to the API and adds the visitor's country.
// Through a plain rewrite, the API would see this server's location instead.
import { API_URL } from "@/lib/api";

export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > 64_000) return new Response("batch too large", { status: 413 });
  const res = await fetch(`${API_URL}/api/events`, {
    method: "POST",
    body,
    headers: {
      "content-type": "text/plain",
      "x-client-country": request.headers.get("x-vercel-ip-country") ?? "",
    },
  });
  return new Response(await res.text(), { status: res.status });
}
