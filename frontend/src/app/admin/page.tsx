// Admin analytics dashboard (FR-A1..A12). Rendered on the client: it needs the
// operator's token, and its numbers must never be cached.
import { Suspense } from "react";

import AdminApp from "@/components/admin/AdminApp";

export const metadata = { title: "Admin · Grounded", robots: { index: false } };

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading dashboard…</p>}>
      <AdminApp />
    </Suspense>
  );
}
