import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { api } from "../services/api";

const WishlistContext = createContext(null);

// Keeps the list of wishlisted product ids for the whole site,
// so every heart button and the header count stay in sync.
export function WishlistProvider({ children }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [ids, setIds] = useState([]);
  const [loggedIn, setLoggedIn] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api("/api/wishlist/ids");
      setIds(data.ids);
      setLoggedIn(true);
    } catch {
      setIds([]);
      setLoggedIn(false);
    }
  }, []);

  // Check again on every page change (login, logout and cart changes show up quickly)
  useEffect(() => {
    if (!pathname.startsWith("/admin")) refresh();
  }, [pathname, refresh]);

  const has = useCallback((productId) => ids.includes(String(productId)), [ids]);

  const toggle = useCallback(
    async (productId, size = "") => {
      const id = String(productId);

      if (!loggedIn) {
        navigate("/login");
        return;
      }

      const liked = ids.includes(id);
      // Update the heart straight away, undo it if the server says no
      setIds((current) => (liked ? current.filter((x) => x !== id) : [...current, id]));

      try {
        if (liked) await api(`/api/wishlist/${id}`, { method: "DELETE" });
        else await api("/api/wishlist", { method: "POST", body: { productId: id, size } });
      } catch (err) {
        setIds((current) => (liked ? [...current, id] : current.filter((x) => x !== id)));
        if (err.status === 401) {
          setLoggedIn(false);
          navigate("/login");
        }
      }
    },
    [ids, loggedIn, navigate]
  );

  const value = useMemo(
    () => ({ ids, count: ids.length, has, toggle, loggedIn, refresh }),
    [ids, has, toggle, loggedIn, refresh]
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) throw new Error("useWishlist must be used inside WishlistProvider");
  return context;
}
