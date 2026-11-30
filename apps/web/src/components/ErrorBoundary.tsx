import { Component, type ReactNode } from "react";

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
        <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
          <div className="mx-auto max-w-lg rounded-lg border border-red-200 bg-white p-6 shadow-xs">
            <h1 className="text-lg font-semibold text-slate-900">
              SafeMonth hit a display error
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Your saved plans in IndexedDB were not touched. Reload or reset
              the view to continue.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Reset View
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
