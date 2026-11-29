import React from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'sage';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  disabled,
  className = '',
  ...props
}) => {
  const baseStyles = 'inline-flex items-center justify-center font-medium rounded-2xl transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed select-none shadow-2xs hover:shadow-xs';

  const sizeStyles = {
    sm: 'text-xs px-3.5 py-1.5 gap-1.5 font-semibold',
    md: 'text-sm px-4.5 py-2.5 gap-2 font-semibold',
    lg: 'text-base px-6 py-3.5 gap-2.5 font-bold shadow-xs'
  };

  const variantStyles = {
    // Primary: Highlight Yellow with Dark Charcoal text
    primary: 'bg-[#FFE58A] hover:bg-[#FFF1A8] text-[#243044] border border-[#E8DFC1] focus:ring-[#B18A24]',
    // Secondary: Soft Lemon/Cream with Dark Charcoal text
    secondary: 'bg-[#FFF9E5] hover:bg-[#FFF1A8] text-[#243044] border border-[#E8DFC1] focus:ring-[#FFE58A]',
    // Accent/Sage alias
    sage: 'bg-[#FFF1A8] hover:bg-[#FFE58A] text-[#243044] border border-[#E8DFC1] focus:ring-[#B18A24]',
    // Outline: White with warm border
    outline: 'bg-white hover:bg-[#FFF9E5] text-[#243044] border border-[#E8DFC1] focus:ring-[#B18A24]',
    // Danger: Pale red background with Dark Red text
    danger: 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA] focus:ring-[#EF4444]',
    // Ghost: Transparent with gentle pale cream hover
    ghost: 'bg-transparent hover:bg-[#FFF9E5] text-[#243044] focus:ring-[#E8DFC1] shadow-none hover:shadow-none'
  };

  return (
    <button
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : leftIcon ? (
        <span className="shrink-0">{leftIcon}</span>
      ) : null}
      <span>{children}</span>
      {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
    </button>
  );
};
