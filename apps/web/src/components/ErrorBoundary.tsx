import { Component, type ReactNode } from "react";
import { useT } from "../i18n";
import { Button, Card, Mascot } from "./ui";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

function ErrorFallback({ onReset }: { onReset: () => void }) {
  const t = useT();
  return (
    <main className="min-h-screen bg-[var(--sm-bg)] px-4 py-12 text-[var(--sm-ink)]">
      <div className="mx-auto max-w-lg">
        <Card tone="danger" radius="xl" padding="lg">
          <div className="flex items-start gap-4">
            <Mascot mood="thinking" size={56} />
            <div>
              <h1 className="text-lg font-bold text-[var(--sm-ink)]">
                {t("errorBoundary.title")}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--sm-ink-muted)]">
                {t("errorBoundary.body")}
              </p>
              <Button
                type="button"
                variant="primary"
                className="mt-4"
                onClick={onReset}
              >
                {t("errorBoundary.resetBtn")}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </main>
  );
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
        <ErrorFallback onReset={() => this.setState({ hasError: false })} />
      );
    }

    return this.props.children;
  }
}
