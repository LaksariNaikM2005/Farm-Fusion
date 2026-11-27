import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth"; // custom hook placeholder

type Props = {
  allowedRoles: string[];
  children: React.ReactNode;
};

export const ProtectedRoute: React.FC<Props> = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="flex justify-center items-center h-screen">Loading...</div>;

  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  if (!allowedRoles.includes(user.role))
    return <Navigate to="/login" replace />;

  return <>{children}</>;
};
