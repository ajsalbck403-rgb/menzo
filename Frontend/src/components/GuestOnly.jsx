import { Navigate } from "react-router";
import useOptionalUser from "../hooks/useOptionalUser";

// Keeps signed-in visitors away from guest-only authentication pages.
export default function GuestOnly({ children }) {
  const { user, loading } = useOptionalUser();

  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return children;
}
