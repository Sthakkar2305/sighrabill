import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button, Card, CardContent } from '../ui';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error('ErrorBoundary caught error:', error, info);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-slate-50">
        <Card className="w-full max-w-md">
          <CardContent className="text-center py-8">
            <div className="h-12 w-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-3.5">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Something went wrong
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Please reload the page to recover. If the problem continues, contact
              the shop administrator.
            </p>
            <Button onClick={this.handleReload} className="mt-5">
              <RotateCcw className="h-4 w-4" />
              Reload Page
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
}
