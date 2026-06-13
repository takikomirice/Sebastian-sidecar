import type { ButtonHTMLAttributes, ReactNode } from "react";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode;
  label: string;
  variant?: "primary" | "secondary" | "danger";
};

export const IconButton = ({ icon, label, variant = "secondary", ...props }: IconButtonProps) => (
  <button className={`button ${variant}`} type="button" {...props}>
    {icon}
    <span>{label}</span>
  </button>
);
