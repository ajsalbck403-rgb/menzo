import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../services/api";

export default function useUser() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    api("/api/users/me")
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) navigate("/login", { replace: true });
        else setError(err.message);
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  return { user, setUser, error };
}
