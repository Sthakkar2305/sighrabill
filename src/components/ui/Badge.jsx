import { cn } from '../../utils/cn';

const TONE_CLASSES = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  primary: 'bg-brand-50 text-brand-800 border-brand-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  preparing: 'bg-sky-50 text-sky-800 border-sky-200',
  ready: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  completed: 'bg-slate-100 text-slate-700 border-slate-200',
  cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
  paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  unpaid: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function Badge({ tone = 'neutral', dot = false, className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap',
        TONE_CLASSES[tone] || TONE_CLASSES.neutral,
        className
      )}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 rounded-full bg-current shrink-0"
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
