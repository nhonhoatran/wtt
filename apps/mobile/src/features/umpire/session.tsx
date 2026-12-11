import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { StaffSessionController } from './session-controller';
import { tokenStore } from './token-store';

const Context = createContext<StaffSessionController | null>(null);
export function StaffSessionProvider({ children }: { children: ReactNode }) {
  const [controller] = useState(() => new StaffSessionController(tokenStore));
  useEffect(() => {
    void controller.restore();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void controller.restore();
      else controller.suspend();
    });
    return () => { listener.remove(); controller.suspend(); };
  }, [controller]);
  return <Context.Provider value={controller}>{children}</Context.Provider>;
}
export function useStaffSession() {
  const controller = useContext(Context);
  if (!controller) throw new Error('StaffSessionProvider missing');
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  return { ...state, controller };
}
