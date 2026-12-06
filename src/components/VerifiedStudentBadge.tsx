import { BadgeCheck } from 'lucide-react';

interface VerifiedStudentBadgeProps {
  size?: 'xs' | 'sm';
  className?: string;
}

export function VerifiedStudentBadge({
  size = 'sm',
  className = '',
}: VerifiedStudentBadgeProps) {
  const sizeClasses = size === 'xs' ? 'text-[11px] gap-1' : 'text-xs gap-1';
  const iconClasses = size === 'xs' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span
      aria-label="Verified Student account"
      title="Verified Student (.edu / .edu.gh academic email)"
      className={`inline-flex items-center font-medium text-emerald-900 whitespace-nowrap shrink-0 ${sizeClasses} ${className}`}
    >
      <BadgeCheck className={`${iconClasses} text-emerald-800 shrink-0`} aria-hidden="true" />
      <span>Verified Student</span>
    </span>
  );
}
