import React from "react";

interface CardProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({ title, children, className = "" }) => {
  return (
    <div className={`bg-white dark:bg-gray-800 rounded shadow p-4 ${className}`}>
      {title && <h2 className="text-lg font-semibold mb-2 text-gray-900 dark:text-gray-100">{title}</h2>}
      {children}
    </div>
  );
};
