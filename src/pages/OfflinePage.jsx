import { WifiOff, RotateCcw } from 'lucide-react';
import { Card, CardContent, Button } from '../components/ui';

export default function OfflinePage() {
  return (
    <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="text-center py-8 px-6">
          <div className="h-12 w-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-3.5">
            <WifiOff className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">You are offline</h1>
          <p className="text-sm text-slate-500 mt-1">
            Connect to the internet to order.
          </p>
          <Button onClick={() => window.location.reload()} className="mt-5">
            <RotateCcw className="h-4 w-4" />
            Retry
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
