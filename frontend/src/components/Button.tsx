import React from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  children: React.ReactNode;
}

const baseClasses = "px-4 py-2 rounded focus:outline-none focus:ring-2 focus:ring-offset-2";

export const Button: React.FC<ButtonProps> = ({
  variant = "primary",
  className = "",
  children,
  ...rest
}) => {
  const variantClasses = {
    primary: "bg-primary text-white hover:bg-primary/80 focus:ring-primary",
    secondary: "bg-secondary text-white hover:bg-secondary/80 focus:ring-secondary",
    danger: "bg-red-600 text-white hover:bg-red-700 focus:ring-red-500",
  }[variant];
  return (
    <button
      className={`${baseClasses} ${variantClasses} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
