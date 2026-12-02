import { useEffect, useState } from "react";
import { api } from "../services/api";

// For public pages: gives the user if signed in, otherwise null (no redirect)
export default function useOptionalUser() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    api("/api/users/me")
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { user, loading };
}
