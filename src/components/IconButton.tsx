import type { ButtonHTMLAttributes, ReactNode } from "react";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode;
  iconOnly?: boolean;
  label: string;
  variant?: "primary" | "secondary" | "danger";
};

export const IconButton = ({
  className,
  icon,
  iconOnly = false,
  label,
  variant = "secondary",
  "aria-label": ariaLabel,
  ...props
}: IconButtonProps) => (
  <button
    aria-label={iconOnly ? (ariaLabel ?? label) : ariaLabel}
    className={["button", variant, iconOnly ? "iconOnlyButton" : "", className ?? ""].filter(Boolean).join(" ")}
    title={iconOnly ? label : props.title}
    type="button"
    {...props}
  >
    {icon}
    {iconOnly ? null : <span>{label}</span>}
  </button>
);
