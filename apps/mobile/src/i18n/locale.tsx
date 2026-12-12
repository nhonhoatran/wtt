import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { en, vi, type Copy } from './copy';

export type Locale = 'vi' | 'en';
const KEY = 'vttf.locale';
const Context = createContext<{ locale: Locale; t: Copy; toggle: () => void } | null>(null);
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(getLocales()[0]?.languageCode === 'en' ? 'en' : 'vi');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY)
      .then((value) => {
        if (alive && (value === 'vi' || value === 'en')) setLocale(value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  const toggle = () => {
    const value = locale === 'vi' ? 'en' : 'vi';
    setLocale(value);
    void AsyncStorage.setItem(KEY, value).catch(() => undefined);
  };
  return (
    <Context.Provider value={{ locale, t: locale === 'vi' ? vi : en, toggle }}>
      {ready ? children : null}
    </Context.Provider>
  );
}
export function useLocale() {
  const value = useContext(Context);
  if (!value) throw new Error('LocaleProvider missing');
  return value;
}
