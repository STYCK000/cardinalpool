import React from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { BrandMark, btn } from './ui';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[CardiRide] Uncaught UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReturnHome = () => {
    window.location.hash = '#home';
    this.setState({ hasError: false, errorMessage: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper p-5 text-hig-label">
        <div className="w-full max-w-md space-y-5 rounded-[24px] border border-[var(--hig-separator)] bg-hig-elevated p-6 text-center shadow-hig-sheet sm:p-7">
          <div className="flex justify-center">
            <BrandMark size="md" />
          </div>

          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-hig-accent-tint text-hig-accent">
            <AlertTriangle className="h-6 w-6" />
          </div>

          <div className="space-y-1.5">
            <h1 className="hig-title-2 text-hig-label">Something Went Wrong</h1>
            <p className="text-[14px] leading-relaxed text-slate-500">
              CardiRide hit an unexpected snag. Your trips, bookings, and tickets are safe — reload to pick up where you left off.
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-[12px] border border-[var(--hig-separator)] bg-surface-2 px-3 py-2 text-left font-mono text-[11.5px] text-slate-500">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReturnHome}
              className={`${btn('secondary')} min-h-[46px] flex-1`}
            >
              <Home className="h-4 w-4" />
              Return Home
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className={`${btn('primary')} min-h-[46px] flex-1`}
            >
              <RotateCw className="h-4 w-4" />
              Reload CardiRide
            </button>
          </div>
        </div>
      </div>
    );
  }
}
