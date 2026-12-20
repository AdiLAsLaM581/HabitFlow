import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

interface Props {
  children: React.ReactNode;
}

class ErrorBoundary extends React.Component<Props, State> {
  declare props: Props;
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let display = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (typeof parsed?.error === 'string') {
        display = parsed.error;
      }
    } catch {
      // Keep original message
    }
    return { hasError: true, message: display };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#101922] text-[#182632] dark:text-[#F4F1EC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-2xl p-8 text-center space-y-4">
            <div className="w-11 h-11 mx-auto rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center">
              <AlertCircle size={20} />
            </div>
            <h1 className="font-serif text-2xl font-medium tracking-tight">Something went wrong</h1>
            <p className="text-sm text-[#5A6673] dark:text-[#C9C1B1] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-xs uppercase tracking-[0.07em] font-semibold transition-colors"
            >
              <RefreshCw size={14} />
              Reload workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
