import { create } from "zustand";

export interface CornerMessage {
  id: number;
  title: string;
  body: string;
}

interface CornerState {
  messages: CornerMessage[];
  /** Shows small messages in the window's corner, newest last. */
  show: (messages: Omit<CornerMessage, "id">[]) => void;
  dismiss: (id: number) => void;
}

/** At most this many show at once; older ones make room. */
export const MAX_CORNER_MESSAGES = 4;

let nextId = 1;

/** Small corner messages (new records and career highs), shown by `components/CornerMessages.tsx`. */
export const useCornerStore = create<CornerState>()((set) => ({
  messages: [],
  show: (messages) =>
    set((state) => ({
      messages: [...state.messages, ...messages.map((m) => ({ ...m, id: nextId++ }))].slice(-MAX_CORNER_MESSAGES),
    })),
  dismiss: (id) => set((state) => ({ messages: state.messages.filter((m) => m.id !== id) })),
}));
