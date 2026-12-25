import { createContext, useContext } from "react";

export const WidgetRow = createContext<{ thread: number; row: number } | null>(null);
export const useWidgetRow = () => useContext(WidgetRow);

export const WidgetIndex = createContext(0);
export const WidgetFence = createContext(0);
/** Set where the block is itself a saved artifact, so nothing in it offers to
 *  save it again. */
export const HideSave = createContext(false);
