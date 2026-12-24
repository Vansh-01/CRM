import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-amber-roast text-white hover:bg-amber-dark active:bg-espresso-900 shadow-sm',
  secondary: 'bg-cream-200 text-espresso-900 hover:bg-cream-300 border border-cream-300',
  ghost: 'bg-transparent text-espresso-800 hover:bg-cream-200',
  danger: 'bg-terracotta-600 text-white hover:opacity-90',
  success: 'bg-sage-600 text-white hover:opacity-90',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  const sizeClass = size === 'lg' ? 'min-h-[52px] px-5 text-base font-semibold' : 'min-h-[44px] px-4 text-sm font-medium';
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-amber-roast focus:ring-offset-2 focus:ring-offset-cream-100 ${sizeClass} ${variantClasses[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Input({ label, hint, error, id, className = '', ...props }: InputProps) {
  const inputId = id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-espresso-900">
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full min-h-[48px] rounded-xl border bg-white px-3.5 text-base text-espresso-900 placeholder:text-espresso-700/50 focus:outline-none focus:ring-2 focus:ring-amber-roast ${
          error ? 'border-terracotta-600' : 'border-cream-300'
        } ${className}`}
        {...props}
      />
      {hint && !error && <p className="text-xs text-espresso-700">{hint}</p>}
      {error && <p className="text-xs font-medium text-terracotta-600">{error}</p>}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-sm sm:p-5 ${className}`}>
      {children}
    </div>
  );
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
  children: ReactNode;
}) {
  const classes = {
    neutral: 'bg-cream-200 text-espresso-800',
    success: 'bg-sage-100 text-sage-600',
    warning: 'bg-amber-soft text-amber-dark',
    danger: 'bg-terracotta-100 text-terracotta-600',
    accent: 'bg-espresso-900 text-cream-50',
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${classes}`}>
      {children}
    </span>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-espresso-700" role="status">
      <Loader2 className="h-7 w-7 animate-spin text-amber-roast" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-cream-300 bg-cream-50/70 px-6 py-10 text-center">
      {icon && <div className="mb-3 text-amber-roast">{icon}</div>}
      <h3 className="text-base font-semibold text-espresso-900">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-espresso-700">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success' | 'warning';
  children: ReactNode;
}) {
  const styles = {
    error: 'border-terracotta-600/30 bg-terracotta-100 text-terracotta-600',
    success: 'border-sage-600/30 bg-sage-100 text-sage-600',
    warning: 'border-amber-roast/30 bg-amber-soft text-amber-dark',
  }[tone];

  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-medium ${styles}`} role="alert">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-espresso-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-cream-50 p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-espresso-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-espresso-700 hover:bg-cream-200"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
