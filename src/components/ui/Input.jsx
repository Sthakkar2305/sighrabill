import { forwardRef } from 'react';
import { cn } from '../../utils/cn';

export function Label({ className, htmlFor, required, children }) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn('block text-sm font-medium text-slate-700 mb-1.5', className)}
    >
      {children}
      {required && <span className="text-rose-600 ml-0.5">*</span>}
    </label>
  );
}

const controlBase =
  'w-full bg-white text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-lg text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600 disabled:bg-slate-50 disabled:text-slate-400';

export const Input = forwardRef(function Input(
  { className, error, leftIcon: LeftIcon, ...props },
  ref
) {
  return (
    <div className="w-full">
      <div className="relative">
        {LeftIcon && (
          <LeftIcon
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
        )}
        <input
          ref={ref}
          className={cn(
            controlBase,
            'h-11 px-3',
            LeftIcon && 'pl-9',
            error && 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20',
            className
          )}
          aria-invalid={Boolean(error) || undefined}
          {...props}
        />
      </div>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
});

export const Select = forwardRef(function Select(
  { className, error, children, ...props },
  ref
) {
  return (
    <div className="w-full">
      <select
        ref={ref}
        className={cn(
          controlBase,
          'h-11 px-3 pr-8',
          error && 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20',
          className
        )}
        aria-invalid={Boolean(error) || undefined}
        {...props}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
});

export const Textarea = forwardRef(function Textarea(
  { className, error, rows = 3, ...props },
  ref
) {
  return (
    <div className="w-full">
      <textarea
        ref={ref}
        rows={rows}
        className={cn(
          controlBase,
          'p-3 resize-y',
          error && 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20',
          className
        )}
        aria-invalid={Boolean(error) || undefined}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
});
