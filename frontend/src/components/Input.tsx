import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input: React.FC<InputProps> = ({ label, error, className = "", ...rest }) => {
  return (
    <div className={`mb-4 ${className}`}>
      {label && <label className="block text-gray-700 dark:text-gray-200 mb-1">{label}</label>}
      <input
        className={`w-full p-2 border rounded ${error ? "border-red-500" : "border-gray-300"}`}
        {...rest}
      />
      {error && <p className="text-red-600 text-sm mt-1">{error}</p>}
    </div>
  );
};
