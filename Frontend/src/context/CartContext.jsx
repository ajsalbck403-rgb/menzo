import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { api } from "../services/api";

const CartContext = createContext(null);

// Keeps the number on the bag icon up to date on every page.
export function CartProvider({ children }) {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const data = await api("/api/cart/count");
      setCount(data.count);
    } catch {
      setCount(0); // not signed in
    }
  }, []);

  useEffect(() => {
    if (!pathname.startsWith("/admin")) refresh();
  }, [pathname, refresh]);

  const value = useMemo(() => ({ count, refresh }), [count, refresh]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
