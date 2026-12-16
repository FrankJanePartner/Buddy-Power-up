import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ReactNode } from 'react';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#13161C]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'emerald';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants = {
    primary:
      'bg-[#FF6B1A] text-white hover:bg-[#EA580C] active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-[#FF6B1A]/60',
    secondary:
      'border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 dark:border-white/12 dark:bg-[#191D25] dark:text-slate-100 dark:hover:bg-[#202631]',
    ghost:
      'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white',
    danger:
      'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-2 focus-visible:ring-rose-500/60',
    emerald:
      'bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500/60',
  };

  const sizes = {
    sm: 'min-h-[40px] sm:min-h-[38px] px-3 py-1.5 text-xs',
    md: 'min-h-[44px] sm:min-h-[42px] px-4 py-2 text-sm',
    lg: 'min-h-[48px] sm:min-h-[46px] px-5 py-2.5 text-sm',
  };

  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none focus:outline-none cursor-pointer touch-manipulation',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'w-full min-h-[44px] sm:min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF6B1A] focus:outline-none focus:ring-2 focus:ring-[#FF6B1A]/20 dark:border-white/12 dark:bg-[#0E1116] dark:text-slate-100 dark:placeholder:text-slate-500',
        className
      )}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        'w-full min-h-[44px] sm:min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:border-[#FF6B1A] focus:outline-none focus:ring-2 focus:ring-[#FF6B1A]/20 dark:border-white/12 dark:bg-[#0E1116] dark:text-slate-100',
        className
      )}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF6B1A] focus:outline-none focus:ring-2 focus:ring-[#FF6B1A]/20 dark:border-white/12 dark:bg-[#0E1116] dark:text-slate-100 dark:placeholder:text-slate-500',
        className
      )}
    />
  );
}

export function FieldLabel({
  children,
  htmlFor,
}: {
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
    >
      {children}
    </label>
  );
}

export function Avatar({
  src,
  name,
  slot,
  size = 'md',
}: {
  src?: string;
  name: string;
  slot?: 1 | 2;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-10 w-10 text-sm';
  const ring =
    slot === 1
      ? 'ring-2 ring-[#FF6B1A]'
      : slot === 2
        ? 'ring-2 ring-slate-400 dark:ring-slate-300'
        : 'ring-1 ring-slate-200 dark:ring-white/15';

  const initials = name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={cn('rounded-full object-cover shrink-0 bg-slate-800', dims, ring)}
      />
    );
  }

  return (
    <div
      className={cn(
        'rounded-full flex items-center justify-center font-display font-semibold shrink-0 bg-slate-200 text-slate-800 dark:bg-[#1E242E] dark:text-slate-100',
        dims,
        ring
      )}
    >
      {initials || 'R'}
    </div>
  );
}

export function ProgressBar({
  value,
  color = 'orange',
}: {
  value: number;
  color?: 'orange' | 'silver' | 'emerald';
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const fill =
    color === 'orange'
      ? 'bg-[#FF6B1A]'
      : color === 'emerald'
        ? 'bg-emerald-500'
        : 'bg-slate-600 dark:bg-slate-200';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
      <div
        className={cn('h-full rounded-full transition-all duration-300', fill)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
