"use client";

import { ErrorState } from "@/components/shared/states";

export default function StatusError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-3xl p-4 py-10">
      <ErrorState message="The status page could not be loaded." onRetry={reset} />
    </main>
  );
}
