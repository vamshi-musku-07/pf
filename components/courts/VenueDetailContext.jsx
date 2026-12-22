import { createContext, useCallback, useContext, useMemo, useState } from "react";

const VenueDetailContext = createContext(null);

export function VenueDetailProvider({ children, initialVenue = null }) {
  const [playlist, setPlaylist] = useState(() => (initialVenue ? [initialVenue] : []));
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [slotsVenue, setSlotsVenue] = useState(null);

  const openVenue = useCallback((venue, venues) => {
    const list = venues?.length ? venues : [venue];
    const index = Math.max(
      0,
      list.findIndex((item) => item.id === venue.id)
    );
    setPlaylist(list);
    setSelectedIndex(index);
    setSlotsVenue(null);
  }, []);

  const closeVenue = useCallback(() => {
    setPlaylist([]);
    setSelectedIndex(0);
    setSlotsVenue(null);
  }, []);

  const openSlots = useCallback((venue) => {
    setSlotsVenue(venue);
  }, []);

  const closeSlots = useCallback(() => {
    setSlotsVenue(null);
  }, []);

  const value = useMemo(
    () => ({
      playlist,
      selectedIndex,
      setSelectedIndex,
      selectedVenue: playlist[selectedIndex] || null,
      slotsVenue,
      openVenue,
      closeVenue,
      openSlots,
      closeSlots }),
    [playlist, selectedIndex, slotsVenue, openVenue, closeVenue, openSlots, closeSlots]
  );

  return (
    <VenueDetailContext.Provider value={value}>{children}</VenueDetailContext.Provider>
  );
}

export function useVenueDetail() {
  const context = useContext(VenueDetailContext);
  if (!context) {
    throw new Error("useVenueDetail must be used within VenueDetailProvider");
  }
  return context;
}
