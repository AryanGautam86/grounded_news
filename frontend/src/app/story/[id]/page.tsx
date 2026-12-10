// Story page: cited bullets, source list, coverage timeline, checker status (FR-R4).
export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <main className="mx-auto max-w-3xl p-6">Story {id} (coming in step 4)</main>;
}
