import { createContext, useContext } from "react";
import type { TimeData } from "./time";
export type Session = {
  data: TimeData;
  day: string;
  save: (data: TimeData, event: string) => void;
};
export const TimeContext = createContext<Session | null>(null);
export function useTime() {
  return useContext(TimeContext)!;
}
