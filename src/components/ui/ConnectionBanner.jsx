import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function ConnectionBanner({ context = 'general' }) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  const message =
    context === 'customer'
      ? 'Offline — connect to the internet to order.'
      : 'You are offline. Live updates and database actions are paused until reconnected.';

  return (
    <div
      role="alert"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs sm:text-sm flex items-center justify-center gap-2 no-print"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <span className="font-medium">{message}</span>
    </div>
  );
}
