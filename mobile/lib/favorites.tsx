import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Deal } from "./api";

const storageKey = (userId: string) => `@livekaart_favorites_${userId}`;

interface FavoritesContextType {
  favorites: Deal[];
  isFavorited: (dealId: string) => boolean;
  toggle: (deal: Deal) => void;
}

const FavoritesContext = createContext<FavoritesContextType>({
  favorites: [],
  isFavorited: () => false,
  toggle: () => {},
});

export function FavoritesProvider({
  userId,
  children,
}: {
  userId: string | null;
  children: React.ReactNode;
}) {
  const [favorites, setFavorites] = useState<Deal[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
    if (!userId) {
      setFavorites([]);
      setLoaded(true);
      return;
    }
    AsyncStorage.getItem(storageKey(userId)).then((raw) => {
      if (raw) {
        try { setFavorites(JSON.parse(raw)); } catch {}
      }
      setLoaded(true);
    });
  }, [userId]);

  useEffect(() => {
    if (!userId || !loaded) return;
    AsyncStorage.setItem(storageKey(userId), JSON.stringify(favorites));
  }, [favorites, userId, loaded]);

  const isFavorited = useCallback(
    (dealId: string) => favorites.some((d) => d.id === dealId),
    [favorites]
  );

  const toggle = useCallback(
    (deal: Deal) => {
      setFavorites((prev) =>
        prev.some((d) => d.id === deal.id)
          ? prev.filter((d) => d.id !== deal.id)
          : [...prev, deal]
      );
    },
    []
  );

  return (
    <FavoritesContext.Provider value={{ favorites, isFavorited, toggle }}>
      {children}
    </FavoritesContext.Provider>
  );
}

export const useFavorites = () => useContext(FavoritesContext);
