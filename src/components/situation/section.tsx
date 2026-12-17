"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { Component, startTransition, Suspense } from "react";
import { ErrorState } from "@/components/shared/states";
import { Skeleton } from "@/components/ui/skeleton";

type Props = { name: string; children: React.ReactNode; retry: () => void };
type State = { error: (Error & { digest?: string }) | null; children: React.ReactNode };

class Boundary extends Component<Props, State> {
  state: State = { error: null, children: this.props.children };
  static getDerivedStateFromError(error: Error) {
    unstable_rethrow(error); // Redirects and not-found are not failures.
    return { error };
  }
  /** Fresh server content clears the error, so live refreshes also recover. */
  static getDerivedStateFromProps(props: Props, state: State): State | null {
    return props.children === state.children ? null : { error: null, children: props.children };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <ErrorState message={`${this.props.name} could not be loaded.`} requestId={error.digest} onRetry={this.props.retry} />;
  }
}

/** Streams one section and keeps its failure local. */
export function Section({ name, children, className }: { name: string; children: React.ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <div className={className}>
      <Boundary name={name} retry={() => startTransition(() => router.refresh())}>
        <Suspense fallback={<Skeleton className="h-32" aria-label={`Loading ${name}`} />}>{children}</Suspense>
      </Boundary>
    </div>
  );
}
