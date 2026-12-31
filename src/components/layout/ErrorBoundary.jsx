import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button, Card, CardContent } from '../ui';

function isChunkLoadError(error) {
  const msg = String(error?.message || error || '');
  return (
    error?.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg)
  );
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, reloading: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  handleReload = async () => {
    this.setState({ reloading: true });
    try {
      if ('caches' in window) {
        const names = await window.caches.keys();
        await Promise.all(names.map((name) => window.caches.delete(name)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.unregister()));
      }
    } catch {
      // Fall through to reload regardless
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const chunkError = isChunkLoadError(this.state.error);
    const isAdminRoute =
      typeof window !== 'undefined' &&
      window.location.pathname.startsWith('/admin');
    const detailMessage =
      isAdminRoute && !chunkError && this.state.error?.message
        ? String(this.state.error.message).slice(0, 180)
        : '';

    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-slate-50">
        <Card className="w-full max-w-md">
          <CardContent className="text-center py-8">
            <div className="h-12 w-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-3.5">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              {chunkError ? 'Update available' : 'Something went wrong'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {chunkError
                ? 'A newer version of this app was deployed. Reload to load the latest files.'
                : 'Please reload the page to recover. If the problem continues, contact the shop administrator.'}
            </p>
            {detailMessage && (
              <p className="mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 break-words font-mono text-left">
                {detailMessage}
              </p>
            )}
            <Button
              onClick={this.handleReload}
              loading={this.state.reloading}
              className="mt-5"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Page
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
}
