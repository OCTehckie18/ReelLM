import Link from "next/link";
import type { ComponentProps } from "react";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[0.95rem] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export const buttonStyles = {
  primary: `${base} bg-accent text-bg hover:brightness-110`,
  secondary: `${base} border border-border bg-surface-2 text-text hover:bg-border`,
  ghost: `${base} text-muted hover:bg-surface-2 hover:text-text`,
  danger: `${base} border border-border text-danger hover:bg-surface-2`,
};

type Variant = keyof typeof buttonStyles;

export function Button({ variant = "primary", className = "", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={`${buttonStyles[variant]} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${buttonStyles[variant]} ${className}`} {...props} />;
}

export function Logo() {
  return (
    <span className="font-display text-xl font-bold tracking-tight">
      Reel<span className="text-accent">LM</span>
    </span>
  );
}
