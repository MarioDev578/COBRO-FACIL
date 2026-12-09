import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Faltan EXPO_PUBLIC_SUPABASE_URL o EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env'
  );
}

// Con señal débil una petición puede quedarse colgada mucho tiempo.
// Cortamos a los 20 s para que la app pase a modo "sin conexión" y siga respondiendo.
const LIMITE_MS = 20000;

const fetchConLimite: typeof fetch = (input, init) => {
  const control = new AbortController();
  const externa = init?.signal;
  if (externa) {
    if (externa.aborted) control.abort();
    else externa.addEventListener('abort', () => control.abort());
  }
  const temporizador = setTimeout(() => control.abort(), LIMITE_MS);
  return fetch(input, { ...init, signal: control.signal }).finally(() =>
    clearTimeout(temporizador)
  );
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
  global: { fetch: fetchConLimite },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Mantiene el auto-refresh atado al estado de la app (recomendado por Supabase).
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});