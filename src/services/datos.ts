/**
 * Almacén central de datos de la app.
 *
 * - Caché local: clientes y movimientos se guardan en el teléfono, así cada pantalla
 *   se muestra al instante y se actualiza en segundo plano.
 * - Sincronización incremental: solo se descargan los movimientos nuevos.
 * - Sin conexión: los movimientos nuevos se guardan en una cola local y se suben
 *   automáticamente cuando vuelve internet.
 * - Tiempo real: si otro dispositivo agrega algo, se refresca solo.
 */
import { useSyncExternalStore } from 'react';
import { AppState, Platform, type NativeEventSubscription } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';
import {
  esErrorDeRed,
  leerMovimientosCrudos,
  leerTodosLosReinicios,
  listarClientes,
  subirMovimientoPendiente,
  type Cliente,
  type Movimiento,
  type MovimientoPendiente,
  type TipoMovimiento,
} from './cobros';

// ---------- Estado público ----------

export type EstadoDatos = {
  /** Ya hay datos para mostrar (de la caché o del servidor). */
  listo: boolean;
  clientes: Cliente[];
  /** Movimientos del servidor + pendientes, más recientes primero. */
  movs: Movimiento[];
  pendientes: MovimientoPendiente[];
  sinConexion: boolean;
  sincronizando: boolean;
  ultimaSync: string | null;
};

let estado: EstadoDatos = {
  listo: false,
  clientes: [],
  movs: [],
  pendientes: [],
  sinConexion: false,
  sincronizando: false,
  ultimaSync: null,
};

const oyentes = new Set<() => void>();

function emitir(cambios: Partial<EstadoDatos>) {
  estado = { ...estado, ...cambios };
  oyentes.forEach((o) => o());
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export function obtenerEstadoDatos(): EstadoDatos {
  return estado;
}

/** Hook para leer los datos en cualquier pantalla. */
export function useDatos(): EstadoDatos {
  return useSyncExternalStore(suscribir, obtenerEstadoDatos, obtenerEstadoDatos);
}

// ---------- Datos crudos del servidor ----------

let clientesSrv: Cliente[] = [];
let movsSrv: Movimiento[] = []; // sin cuenta_actual
let reinicios = new Map<string, string>(); // cliente_id -> último reinicio
let ultimaCompleta = 0; // ms de la última descarga completa
let ultimoRefresco = 0; // ms del último refresco correcto

// id del servidor -> clave local, para que la fila no "reaparezca" al sincronizarse.
const clavesLocales = new Map<string, string>();

function recalcular() {
  const servidor = movsSrv.map((m) => {
    const desde = reinicios.get(String(m.cliente_id));
    return {
      ...m,
      cuenta_actual: !desde || m.created_at > desde,
      clave: clavesLocales.get(String(m.id)) ?? String(m.id),
    };
  });
  const locales: Movimiento[] = estado.pendientes.map((p) => ({
    id: `local-${p.id_local}`,
    cliente_id: p.cliente_id,
    tipo: p.tipo,
    monto: p.monto,
    concepto: p.concepto,
    fecha: p.fecha,
    fecha_vencimiento: p.fecha_vencimiento,
    created_at: p.creado,
    cuenta_actual: true,
    pendiente: true,
    clave: `local-${p.id_local}`,
  }));
  const movs = [...locales, ...servidor].sort((a, b) =>
    a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0
  );
  emitir({ clientes: clientesSrv, movs });
}

// ---------- Persistencia ----------

const CLAVE_COLA = 'cobrofacil_cola_movimientos_v1';
const ARCHIVO_CACHE = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}cobrofacil-cache-v1.json`
  : null;
const CLAVE_CACHE_WEB = 'cobrofacil_cache_v1';

type Cache = {
  v: 1;
  clientes: Cliente[];
  movs: Movimiento[];
  reinicios: [string, string][];
  ultimaCompleta: number;
  ultimaSync: string | null;
};

async function leerCache(): Promise<Cache | null> {
  try {
    let texto: string | null = null;
    if (ARCHIVO_CACHE && Platform.OS !== 'web') {
      const info = await FileSystem.getInfoAsync(ARCHIVO_CACHE);
      if (info.exists) texto = await FileSystem.readAsStringAsync(ARCHIVO_CACHE);
    } else {
      texto = await AsyncStorage.getItem(CLAVE_CACHE_WEB);
    }
    if (!texto) return null;
    const cache = JSON.parse(texto) as Cache;
    return cache.v === 1 ? cache : null;
  } catch {
    return null;
  }
}

let temporizadorGuardar: ReturnType<typeof setTimeout> | null = null;
function guardarCache() {
  if (temporizadorGuardar) clearTimeout(temporizadorGuardar);
  temporizadorGuardar = setTimeout(() => {
    temporizadorGuardar = null;
    const cache: Cache = {
      v: 1,
      clientes: clientesSrv,
      movs: movsSrv,
      reinicios: [...reinicios.entries()],
      ultimaCompleta,
      ultimaSync: estado.ultimaSync,
    };
    const texto = JSON.stringify(cache);
    const escritura =
      ARCHIVO_CACHE && Platform.OS !== 'web'
        ? FileSystem.writeAsStringAsync(ARCHIVO_CACHE, texto)
        : AsyncStorage.setItem(CLAVE_CACHE_WEB, texto);
    escritura.catch(() => {
      // Si no se puede guardar la caché, la app sigue funcionando con red.
    });
  }, 800);
}

async function leerCola(): Promise<MovimientoPendiente[]> {
  try {
    const texto = await AsyncStorage.getItem(CLAVE_COLA);
    return texto ? (JSON.parse(texto) as MovimientoPendiente[]) : [];
  } catch {
    return [];
  }
}

// La cola en memoria (estado.pendientes) es la fuente de verdad;
// las escrituras al teléfono se encadenan para que siempre quede la última versión.
let escrituraCola: Promise<unknown> = Promise.resolve();

function cambiarCola(cambio: (cola: MovimientoPendiente[]) => MovimientoPendiente[]): Promise<void> {
  const cola = cambio(estado.pendientes);
  estado = { ...estado, pendientes: cola };
  recalcular();
  const texto = JSON.stringify(cola);
  const p = escrituraCola.then(() => AsyncStorage.setItem(CLAVE_COLA, texto));
  escrituraCola = p.catch(() => undefined);
  return p;
}

// ---------- Carga inicial ----------

let cargaInicial: Promise<void> | null = null;

function cargarDesdeTelefono(): Promise<void> {
  if (!cargaInicial) {
    cargaInicial = (async () => {
      const [cache, cola] = await Promise.all([leerCache(), leerCola()]);
      if (cache) {
        clientesSrv = cache.clientes;
        movsSrv = cache.movs;
        reinicios = new Map(cache.reinicios);
        ultimaCompleta = cache.ultimaCompleta;
      }
      estado = { ...estado, pendientes: cola, ultimaSync: cache?.ultimaSync ?? null };
      recalcular();
      if (cache || cola.length > 0) emitir({ listo: true });
    })();
  }
  return cargaInicial;
}

// ---------- Sincronización ----------

// Las operaciones con el servidor van una detrás de otra para no pisarse.
let cadena: Promise<unknown> = Promise.resolve();
function enSerie<T>(tarea: () => Promise<T>): Promise<T> {
  const p = cadena.then(tarea, tarea);
  cadena = p.catch(() => undefined);
  return p;
}

function marcarConexion(ok: boolean) {
  if (estado.sinConexion === ok) emitir({ sinConexion: !ok });
}

/** Sube los movimientos de la cola. Devuelve false si no hubo conexión. */
async function subirCola(): Promise<boolean> {
  if (estado.pendientes.length === 0) return true;
  emitir({ sincronizando: true });
  try {
    // Se recorre una foto de la cola; lo que se agregue mientras tanto sale en la próxima vuelta.
    for (const p of [...estado.pendientes]) {
      try {
        const fila = await subirMovimientoPendiente(p);
        if (fila) clavesLocales.set(String(fila.id), `local-${p.id_local}`);
        if (fila && !movsSrv.some((m) => String(m.id) === String(fila.id))) {
          movsSrv = [...movsSrv, fila];
        }
        await cambiarCola((cola) => cola.filter((x) => x.id_local !== p.id_local));
        marcarConexion(true);
      } catch (e) {
        if (esErrorDeRed(e)) {
          marcarConexion(false);
          return false;
        }
        // Error del servidor (no de red): se guarda el motivo y se reintenta más tarde.
        const mensaje = e instanceof Error ? e.message : 'Error desconocido';
        await cambiarCola((cola) =>
          cola.map((x) => (x.id_local === p.id_local ? { ...x, error: mensaje } : x))
        );
      }
    }
    guardarCache();
    return true;
  } finally {
    emitir({ sincronizando: false });
  }
}

const SEIS_HORAS = 6 * 60 * 60 * 1000;

async function descargar(completo: boolean) {
  const necesitaCompleta =
    completo || movsSrv.length === 0 || Date.now() - ultimaCompleta > SEIS_HORAS;

  let desdeISO: string | null = null;
  if (!necesitaCompleta) {
    let max = '';
    for (const m of movsSrv) if (m.created_at > max) max = m.created_at;
    // 2 minutos de margen por si llegó algo con hora ligeramente anterior.
    desdeISO = max ? new Date(new Date(max).getTime() - 2 * 60 * 1000).toISOString() : null;
  }

  const [cs, nuevos, rs] = await Promise.all([
    listarClientes(),
    leerMovimientosCrudos(desdeISO),
    leerTodosLosReinicios(),
  ]);

  clientesSrv = cs;
  if (desdeISO === null) {
    movsSrv = nuevos;
    ultimaCompleta = Date.now();
  } else if (nuevos.length > 0) {
    const porId = new Map(movsSrv.map((m) => [String(m.id), m]));
    for (const m of nuevos) porId.set(String(m.id), m);
    movsSrv = [...porId.values()];
  }
  const mapa = new Map<string, string>();
  for (const r of rs) {
    const k = String(r.cliente_id);
    const actual = mapa.get(k);
    if (!actual || r.created_at > actual) mapa.set(k, r.created_at);
  }
  reinicios = mapa;
}

let refrescoEnCurso: Promise<void> | null = null;

/**
 * Sube lo pendiente y descarga lo nuevo del servidor.
 * `completo: true` vuelve a descargar todo (por ejemplo, al deslizar para actualizar).
 */
export function refrescarDatos(opciones: { completo?: boolean } = {}): Promise<void> {
  if (refrescoEnCurso && !opciones.completo) return refrescoEnCurso;
  const tarea = enSerie(async () => {
    await cargarDesdeTelefono();
    emitir({ sincronizando: true });
    try {
      const conRed = await subirCola();
      if (!conRed) return;
      await descargar(!!opciones.completo);
      ultimoRefresco = Date.now();
      marcarConexion(true);
      emitir({ ultimaSync: new Date().toISOString() });
      recalcular();
      guardarCache();
    } catch (e) {
      if (esErrorDeRed(e)) marcarConexion(false);
      else throw e;
    } finally {
      emitir({ sincronizando: false, listo: true });
    }
  });
  refrescoEnCurso = tarea.finally(() => {
    refrescoEnCurso = null;
  });
  return refrescoEnCurso;
}

/** Para usar al entrar a una pantalla: refresca solo si pasaron más de 15 s. */
export function refrescarSiHaceFalta(): void {
  if (Date.now() - ultimoRefresco < 15000 && estado.pendientes.length === 0) return;
  refrescarDatos().catch(() => {
    // Los errores de servidor se muestran cuando el usuario hace una acción.
  });
}

/** Sube la cola sin descargar todo de nuevo. */
export function sincronizarPendientes(): Promise<boolean> {
  return enSerie(async () => {
    await cargarDesdeTelefono();
    return subirCola();
  });
}

// ---------- Acciones ----------

function idLocal(): string {
  const hex = (n: number) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${Date.now().toString(16)}-${hex(8)}-${hex(8)}`;
}

/**
 * Registra un movimiento al instante. Se guarda en el teléfono y se sube en segundo plano;
 * si no hay internet, queda pendiente y se sube cuando vuelva la conexión.
 */
export async function agregarMovimiento(input: {
  cliente_id: string | number;
  tipo: TipoMovimiento;
  monto: number;
  concepto?: string;
  fecha: string;
  fecha_vencimiento?: string | null;
}): Promise<void> {
  await cargarDesdeTelefono();
  const nuevo: MovimientoPendiente = {
    id_local: idLocal(),
    cliente_id: input.cliente_id,
    tipo: input.tipo,
    monto: input.monto,
    concepto: input.concepto?.trim() || null,
    fecha: input.fecha,
    fecha_vencimiento: input.fecha_vencimiento ?? null,
    creado: new Date().toISOString(),
  };
  await cambiarCola((cola) => [...cola, nuevo]);
  void sincronizarPendientes().catch(() => undefined);
}

/** Quita de la vista local un cliente eliminado (y sus movimientos). */
export async function quitarClienteLocal(clienteId: string | number) {
  await cargarDesdeTelefono();
  const k = String(clienteId);
  clientesSrv = clientesSrv.filter((c) => String(c.id) !== k);
  movsSrv = movsSrv.filter((m) => String(m.cliente_id) !== k);
  await cambiarCola((cola) => cola.filter((p) => String(p.cliente_id) !== k));
  guardarCache();
}

// ---------- Ciclo de vida (al iniciar / cerrar sesión) ----------

let canal: RealtimeChannel | null = null;
let intervalo: ReturnType<typeof setInterval> | null = null;
let suscripcionApp: NativeEventSubscription | null = null;
let temporizadorRealtime: ReturnType<typeof setTimeout> | null = null;

function refrescoPorCambioRemoto() {
  if (temporizadorRealtime) clearTimeout(temporizadorRealtime);
  temporizadorRealtime = setTimeout(() => {
    temporizadorRealtime = null;
    refrescarDatos().catch(() => undefined);
  }, 700);
}

export function iniciarDatos() {
  void cargarDesdeTelefono().then(() => refrescarDatos().catch(() => undefined));

  if (!canal) {
    canal = supabase
      .channel('cobrofacil-datos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'movimientos' }, refrescoPorCambioRemoto)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clientes' }, refrescoPorCambioRemoto)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reinicios_cuenta' },
        refrescoPorCambioRemoto
      )
      .subscribe((estadoCanal) => {
        // Al (re)conectarse el canal, puede haber cambios que no llegaron.
        if (estadoCanal === 'SUBSCRIBED' && estado.listo) refrescoPorCambioRemoto();
      });
  }

  if (!suscripcionApp) {
    suscripcionApp = AppState.addEventListener('change', (s) => {
      if (s === 'active') refrescarDatos().catch(() => undefined);
    });
  }

  if (!intervalo) {
    // Mientras haya pendientes o no haya conexión, reintenta cada 20 s.
    intervalo = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      if (estado.pendientes.length > 0 || estado.sinConexion) {
        refrescarDatos().catch(() => undefined);
      }
    }, 20000);
  }
}

export function detenerDatos() {
  if (canal) {
    void supabase.removeChannel(canal);
    canal = null;
  }
  suscripcionApp?.remove();
  suscripcionApp = null;
  if (intervalo) clearInterval(intervalo);
  intervalo = null;
}
