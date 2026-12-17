import React, { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/* ==========================================================================
   KAYARD.KE AUTOMOTIVE DESIGN SYSTEM TOKENS & REUSABLE COMPONENTS
   ========================================================================== */

// --- BUTTON COMPONENT ---
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'accent' | 'outline' | 'ghost' | 'danger' | 'coral' | 'success';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
  fullWidth?: boolean;
  full?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  full = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyles = 'inline-flex items-center justify-center font-bold transition-all focus:outline-none focus:ring-2 focus:ring-[#176B87]/50 disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.98]';

  const variantStyles = {
    primary: 'bg-[#176B87] hover:bg-[#0A3340] text-white shadow-sm',
    secondary: 'bg-[#EEF7F5] hover:bg-[#DDF4F0] text-[#0A3340] border border-[#D7E7E4]/80',
    accent: 'bg-[#13B8A6] hover:bg-[#13B8A6] text-[#0A3340] shadow-sm',
    outline: 'border border-[#BDE5DE] hover:bg-[#F6FAF9] text-[#12576D]',
    ghost: 'text-[#64748B] hover:bg-[#EEF7F5] hover:text-[#0A3340]',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm',
    coral: 'bg-[#176b87] hover:bg-[#12576D] text-white shadow-sm',
    success: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
  };

  const sizeStyles = {
    sm: 'text-[11px] px-3 py-1.5 rounded-lg gap-1.5',
    md: 'text-xs px-4 py-2.5 rounded-xl gap-2',
    lg: 'text-sm px-5 py-3 rounded-xl gap-2.5'
  };

  const widthStyle = fullWidth || full ? 'w-full' : '';

  return (
    <button
      className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${widthStyle} ${className}`}
      disabled={disabled}
      {...props}
    >
      {icon && <span aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
};

// --- BADGE COMPONENT ---
export interface BadgeProps {
  variant?: 'verified' | 'inspected' | 'escrow' | 'live' | 'accent' | 'neutral' | 'success' | 'warning' | 'danger' | 'outline' | 'secondary' | 'blue' | 'green' | 'orange' | 'premium' | 'info' | 'amber';
  size?: 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  size = 'sm',
  children,
  className = ''
}) => {
  const baseStyles = 'inline-flex items-center font-bold rounded-md backdrop-blur-md select-none';

  const variantStyles = {
    verified: 'bg-[#176B87]/90 text-white border border-[#176B87]',
    inspected: 'bg-emerald-600/95 text-white',
    escrow: 'bg-[#13B8A6]/95 text-[#0A3340]',
    live: 'bg-rose-600 text-white animate-pulse',
    accent: 'bg-[#13B8A6] text-[#0A3340]',
    neutral: 'bg-[#EEF7F5] text-[#12576D] border border-[#D7E7E4]',
    success: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    warning: 'bg-[#F3FAF9] text-[#0A3340] border border-[#BDE5DE]',
    danger: 'bg-rose-50 text-rose-700 border border-rose-200',
    outline: 'bg-transparent text-[#64748B] border border-[#BDE5DE]',
    secondary: 'bg-[#DDF4F0] text-[#0A3340] border border-[#BDE5DE]',
    blue: 'bg-[#F3FAF9] text-[#12576D] border border-[#D7E7E4]',
    green: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    orange: 'bg-[#F3FAF9] text-[#12576D] border border-[#D7E7E4]',
    premium: 'bg-[#F3FAF9] text-[#0A3340] border border-[#BDE5DE]',
    info: 'bg-[#F3FAF9] text-[#12576D] border border-[#D7E7E4]',
    amber: 'bg-[#F3FAF9] text-[#0A3340] border border-[#BDE5DE]'
  };

  const sizeStyles = {
    sm: 'text-[10px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5'
  };

  return (
    <span className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}>
      {children}
    </span>
  );
};

// --- CARD COMPONENTS ---
export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  hoverable?: boolean;
}

export const Card: React.FC<CardProps> = ({ children, hoverable = false, className = '', ...props }) => {
  const hoverStyle = hoverable ? 'hover:shadow-card-hover hover:border-[#BDE5DE]' : '';
  return (
    <div
      className={`bg-white rounded-2xl border border-[#D7E7E4] shadow-card transition-all duration-300 overflow-hidden ${hoverStyle} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className = '', ...props }) => (
  <div className={`p-5 pb-3 border-b border-[#D7E7E4] ${className}`} {...props}>
    {children}
  </div>
);

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({ children, className = '', ...props }) => (
  <h3 className={`text-base font-bold text-[#176B87] font-display ${className}`} {...props}>
    {children}
  </h3>
);

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({ children, className = '', ...props }) => (
  <p className={`text-xs text-[#64748B] mt-0.5 font-medium ${className}`} {...props}>
    {children}
  </p>
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className = '', ...props }) => (
  <div className={`p-5 ${className}`} {...props}>
    {children}
  </div>
);

export const CardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className = '', ...props }) => (
  <div className={`p-5 pt-3 border-t border-[#D7E7E4] ${className}`} {...props}>
    {children}
  </div>
);

// --- FORM INPUT COMPONENTS ---
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({ label, error, icon, className = '', ...props }) => (
  <div className="space-y-1 w-full">
    {label && (
      <label className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
        {label}
      </label>
    )}
    <div className="relative flex items-center">
      {icon && <div className="absolute left-3.5 text-[#94A3B8] pointer-events-none">{icon}</div>}
      <input
        className={`w-full px-3.5 py-2.5 bg-[#F6FAF9] text-[#0A3340] placeholder-[#91CEC5] border border-[#D7E7E4] rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#176B87] focus:bg-white transition-all ${
          icon ? 'pl-10' : ''
        } ${error ? 'border-rose-400 ring-rose-200' : ''} ${className}`}
        {...props}
      />
    </div>
    {error && <p className="text-[10px] text-rose-600 font-bold">{error}</p>}
  </div>
);

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options?: { value: string; label: string }[];
  children?: React.ReactNode;
}

export const Select: React.FC<SelectProps> = ({ label, options, children, className = '', id, ...props }) => {
  const autoId = React.useId();
  const controlId = id || autoId;
  return (
  <div className="space-y-1 w-full">
    {label && (
      <label htmlFor={controlId} className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
        {label}
      </label>
    )}
    <select
      id={controlId}
      className={`w-full px-3.5 py-2.5 bg-[#F6FAF9] text-[#0A3340] border border-[#D7E7E4] rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#176B87] focus:bg-white cursor-pointer transition-all ${className}`}
      {...props}
    >
      {options
        ? options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))
        : children}
    </select>
  </div>
  );
};

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}

export const Textarea: React.FC<TextareaProps> = ({ label, className = '', id, ...props }) => {
  const autoId = React.useId();
  const controlId = id || autoId;
  return (
  <div className="space-y-1 w-full">
    {label && (
      <label htmlFor={controlId} className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
        {label}
      </label>
    )}
    <textarea
      id={controlId}
      className={`w-full p-3 bg-[#F6FAF9] text-[#0A3340] border border-[#D7E7E4] rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#176B87] focus:bg-white transition-all ${className}`}
      {...props}
    />
  </div>
  );
};

// --- TABLE COMPONENTS ---
export const Table: React.FC<React.TableHTMLAttributes<HTMLTableElement>> = ({ children, className = '', ...props }) => (
  <div className="overflow-x-auto w-full">
    <table className={`w-full text-left text-xs border-collapse ${className}`} {...props}>
      {children}
    </table>
  </div>
);

export const TableHeader: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({ children, className = '', ...props }) => (
  <thead className={`border-b border-[#D7E7E4] text-[#64748B] uppercase font-bold text-[10px] bg-[#F6FAF9]/50 ${className}`} {...props}>
    {children}
  </thead>
);

export const TableBody: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({ children, className = '', ...props }) => (
  <tbody className={`divide-y divide-[#D7E7E4] ${className}`} {...props}>
    {children}
  </tbody>
);

export const TableHead: React.FC<React.ThHTMLAttributes<HTMLTableCellElement>> = ({ children, className = '', ...props }) => (
  <th className={`p-3 font-bold ${className}`} {...props}>
    {children}
  </th>
);

export const TableRow: React.FC<React.HTMLAttributes<HTMLTableRowElement>> = ({ children, className = '', ...props }) => (
  <tr className={`hover:bg-[#F6FAF9]/70 transition-colors ${className}`} {...props}>
    {children}
  </tr>
);

export const TableCell: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({ children, className = '', ...props }) => (
  <td className={`p-3 font-medium text-[#12576D] ${className}`} {...props}>
    {children}
  </td>
);

// --- MODAL / DIALOG COMPONENT ---
export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
  /** 'sheet' = full-screen on phones (no inset, no rounded corners), normal dialog from the sm breakpoint up. */
  presentation?: 'dialog' | 'sheet';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'md',
  presentation = 'dialog'
}) => {
  const sheet = presentation === 'sheet';
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = React.useId();

  // Dialog behaviour: Escape closes, the page behind stops scrolling, focus moves into the
  // dialog on open and returns to whatever opened it on close.
  useEffect(() => {
    if (!isOpen) return undefined;
    const previouslyFocused = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function' && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const widthStyles = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl'
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#0A3340]/60 backdrop-blur-sm flex items-center justify-center ${sheet ? 'p-0' : 'p-2'} sm:p-4 overflow-y-auto`}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={`bg-white ${sheet ? 'max-sm:rounded-none max-sm:border-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:max-w-none' : ''} rounded-2xl w-full ${widthStyles[maxWidth]} max-h-[92vh] sm:max-h-[90vh] overflow-y-auto shadow-2xl border border-[#D7E7E4] relative animate-fade-in outline-none`}
      >
        {title && (
          <div className="sticky top-0 z-10 bg-white border-b border-[#D7E7E4] px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
            <div id={titleId} className="min-w-0 flex-1 font-bold text-[#176B87] font-display text-base">{title}</div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="shrink-0 grid h-10 w-10 place-items-center text-[#94A3B8] hover:text-[#12576D] rounded-full hover:bg-[#EEF7F5] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
        <div className="p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
};

// --- ENTERPRISE PAGE HEADER BANNER COMPONENT ---
export interface PageHeaderProps {
  badgeIcon?: React.ReactNode;
  badgeText: string;
  title: string;
  description: string;
  rightElement?: React.ReactNode;
  variant?: 'navy' | 'white';
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  badgeIcon,
  badgeText,
  title,
  description,
  rightElement,
  variant = 'white'
}) => {
  if (variant === 'navy') {
    return (
      <div className="bg-[#176B87] text-white rounded-2xl p-6 md:p-8 shadow-card flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#13B8A6] uppercase tracking-wider mb-1">
            {badgeIcon} {badgeText}
          </div>
          <h1 className="text-2xl font-extrabold font-display">{title}</h1>
          <p className="text-[#BDE5DE] text-xs mt-1 max-w-2xl leading-relaxed">{description}</p>
        </div>
        {rightElement && <div className="shrink-0">{rightElement}</div>}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-[#D7E7E4] shadow-card flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-[#176B87] uppercase tracking-wider mb-1">
          {badgeIcon} {badgeText}
        </div>
        <h1 className="text-2xl font-extrabold text-[#176B87] font-display">{title}</h1>
        <p className="text-[#64748B] text-xs mt-1 max-w-xl">{description}</p>
      </div>
      {rightElement && <div className="shrink-0">{rightElement}</div>}
    </div>
  );
};

// --- SKELETON LOADING PLACEHOLDERS ---
export const SkeletonCard: React.FC = () => (
  <div className="bg-white rounded-2xl border border-[#D7E7E4] overflow-hidden shadow-sm animate-pulse space-y-4">
    <div className="aspect-[4/3] bg-[#DDF4F0]/80 w-full relative" />
    <div className="p-5 space-y-4">
      <div className="space-y-2">
        <div className="h-3 bg-[#DDF4F0] rounded w-1/3" />
        <div className="h-5 bg-[#DDF4F0] rounded w-3/4" />
        <div className="h-7 bg-[#DDF4F0] rounded w-1/2" />
      </div>
      <div className="grid grid-cols-3 gap-2 bg-[#EEF7F5] p-2.5 rounded-xl h-12" />
      <div className="flex gap-2 pt-1">
        <div className="h-9 bg-[#DDF4F0] rounded-xl flex-1" />
        <div className="h-9 bg-[#DDF4F0] rounded-xl w-28" />
      </div>
    </div>
  </div>
);

export const SkeletonGrid: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
    {Array.from({ length: count }).map((_, i) => (
      <SkeletonCard key={i} />
    ))}
  </div>
);

// --- KPI STATS WIDGET ---
export interface StatWidgetProps {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  subtext?: string;
  trend?: string;
  trendType?: 'positive' | 'negative' | 'neutral' | 'warning';
}

export const StatWidget: React.FC<StatWidgetProps> = ({ label, value, icon, subtext, trend, trendType = 'neutral' }) => {
  const trendColor = {
    positive: 'text-emerald-700',
    negative: 'text-rose-600',
    warning: 'text-[#12576D]',
    neutral: 'text-[#64748B]'
  }[trendType];

  return (
    <div className="bg-white p-5 rounded-2xl border border-[#D7E7E4] shadow-card space-y-1">
      <div className="flex items-center justify-between text-[#64748B]">
        <span className="text-[10px] uppercase font-bold tracking-wider">{label}</span>
        <div className="w-5 h-5 flex items-center justify-center">{icon}</div>
      </div>
      <p className="text-2xl font-black text-[#176B87] font-display">{value}</p>
      {trend && <p className={`text-[10px] font-bold ${trendColor}`}>{trend}</p>}
      {!trend && subtext && <p className="text-[10px] text-[#64748B] font-medium">{subtext}</p>}
    </div>
  );
};

export const PageSkeleton: React.FC = () => (
  <div className="space-y-6 animate-pulse">
    <div className="h-24 bg-[#DDF4F0]/80 rounded-2xl w-full" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-24 bg-[#DDF4F0]/60 rounded-2xl" />
      ))}
    </div>
    <div className="h-64 bg-[#DDF4F0]/60 rounded-2xl w-full" />
  </div>
);

// --- INTERSECTION OBSERVER LAZY IMAGE ---
export interface LazyImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
}

export const Image: React.FC<LazyImageProps> = ({
  src,
  alt,
  className = '',
  wrapperClassName = '',
  ...props
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const [hasError, setHasError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!('IntersectionObserver' in window)) {
      setIsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px 0px' }
    );

    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className={`relative overflow-hidden ${wrapperClassName}`}>
      {(!isLoaded || !isInView) && !hasError && (
        <div className="absolute inset-0 bg-[#DDF4F0]/80 animate-pulse flex items-center justify-center z-0">
          <div className="w-6 h-6 border-2 border-[#BDE5DE] border-t-[#13B8A6] rounded-full animate-spin opacity-50" />
        </div>
      )}

      {hasError && (
        <div className="absolute inset-0 bg-[#EEF7F5] flex flex-col items-center justify-center text-[#94A3B8] p-2 text-center text-xs font-semibold">
          <span>Image unavailable</span>
        </div>
      )}

      {isInView && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setIsLoaded(true)}
          onError={() => setHasError(true)}
          className={`transition-opacity duration-300 ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          } ${className}`}
          {...props}
        />
      )}
    </div>
  );
};

// Export Image as LazyImage for backward compatibility
export const LazyImage = Image;

// Canonical shared primitives used by legacy-compatible marketplace pages.
export { Avatar } from './Avatar';
export { Progress } from './Progress';
export { Skeleton, EmptyState } from './Skeleton';
export { Breadcrumb, PriceTag, MapPlaceholder, FilterChip, RangeSlider, Segmented, Drawer, StatCard } from './MarketplacePrimitives';
