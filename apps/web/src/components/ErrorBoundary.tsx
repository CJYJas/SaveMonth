import { Component, type ReactNode } from "react";
import { Button, Card, Mascot } from "./ui";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Designed fallback boundary so unexpected UI errors never show a blank screen or raw trace. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[var(--sm-bg)] px-4 py-12 text-[var(--sm-ink)]">
          <div className="mx-auto max-w-lg">
            <Card tone="danger" radius="xl" padding="lg">
              <div className="flex items-start gap-4">
                <Mascot mood="thinking" size={56} />
                <div>
                  <h1 className="text-lg font-bold text-[var(--sm-ink)]">
                    SafeMonth hit a display error
                  </h1>
                  <p className="mt-1.5 text-sm text-[var(--sm-ink-muted)]">
                    No worries — your saved plans in IndexedDB were not touched.
                    Reload or reset the view to continue.
                  </p>
                  <Button
                    type="button"
                    variant="primary"
                    className="mt-4"
                    onClick={() => this.setState({ hasError: false })}
                  >
                    Reset View
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
