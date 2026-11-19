import { createContext, ReactNode, useContext } from 'react';

const ReadOnlyContext = createContext(false);

/** Marks a subtree as a read-only (history) view: shared mutation controls hide themselves inside it. */
export function ReadOnlyProvider({ children }: { children: ReactNode }) {
  return <ReadOnlyContext.Provider value={true}>{children}</ReadOnlyContext.Provider>;
}

export const useReadOnly = () => useContext(ReadOnlyContext);
