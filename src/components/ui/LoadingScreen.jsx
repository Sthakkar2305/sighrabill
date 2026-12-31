import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { env } from '../../config/env';

export function Spinner({ className }) {
  return (
    <Loader2
      className={cn('h-5 w-5 animate-spin text-brand-700', className)}
      aria-label="Loading"
    />
  );
}

export function Skeleton({ className }) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-slate-200/70', className)}
      aria-hidden="true"
    />
  );
}

export function LoadingScreen({ message = 'Loading…' }) {
  return (
    <div
      className="min-h-[60dvh] flex flex-col items-center justify-center gap-3 px-4"
      role="status"
      aria-live="polite"
    >
      <div className="h-11 w-11 rounded-xl bg-brand-700 text-white flex items-center justify-center font-bold text-sm tracking-tight">
        KP
      </div>
      <div className="flex items-center gap-2 text-sm text-slate-600">
        <Spinner className="h-4 w-4" />
        <span>{message || env.appName}</span>
      </div>
    </div>
  );
}
