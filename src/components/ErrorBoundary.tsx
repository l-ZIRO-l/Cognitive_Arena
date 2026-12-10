import React from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    // Log minimal diagnostic in console without exposing internals in the DOM
    if (typeof console !== 'undefined') {
      console.error('Application boundary caught error:', error.message);
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#1A1A1A] text-[#111315] dark:text-[#F1F3F4] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#282828] border border-black/[0.08] dark:border-white/[0.12] p-7 text-center shadow-lg">
            <h1 className="text-xl font-bold tracking-tight">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#5F6368] dark:text-[#A8B0BA]">
              An unexpected display error occurred. Your saved progress is safe—reload to continue.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 h-11 px-6 rounded-xl bg-[#1A73E8] hover:bg-[#155EC2] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reload Arena</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
