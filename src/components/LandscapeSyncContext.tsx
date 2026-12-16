"use client";

import React, { createContext, useContext, useState } from "react";

interface LandscapeSyncContextValue {
  hoveredMapRegion: string | null;
  setHoveredMapRegion: React.Dispatch<React.SetStateAction<string | null>>;
  selectedMapRegion: string | null;
  setSelectedMapRegion: React.Dispatch<React.SetStateAction<string | null>>;
}

const LandscapeSyncContext = createContext<LandscapeSyncContextValue>({
  hoveredMapRegion: null,
  setHoveredMapRegion: () => {},
  selectedMapRegion: null,
  setSelectedMapRegion: () => {},
});

export function useLandscapeSync() {
  return useContext(LandscapeSyncContext);
}

export function LandscapeStateSyncProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [hoveredMapRegion, setHoveredMapRegion] = useState<string | null>(null);
  const [selectedMapRegion, setSelectedMapRegion] = useState<string | null>(null);

  return (
    <LandscapeSyncContext.Provider
      value={{
        hoveredMapRegion,
        setHoveredMapRegion,
        selectedMapRegion,
        setSelectedMapRegion,
      }}
    >
      {children}
    </LandscapeSyncContext.Provider>
  );
}
