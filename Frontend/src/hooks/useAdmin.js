import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { adminApi } from "../services/adminApi";

export default function useAdmin() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    adminApi("/me")
      .then((data) => {
        if (active) setAdmin(data.admin);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401 || err.status === 403) {
          navigate("/admin/login", { replace: true });
        } else {
          setError(err.message);
        }
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  return { admin, error };
}
