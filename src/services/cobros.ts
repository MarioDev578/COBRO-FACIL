import { supabase } from './supabase';

// Tablas reales en Supabase (ver supabase/schema.sql).
export type Cliente = {
  id: string | number;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  dias_credito: number | null;
  pin_usuario: string | null;
  created_at: string;
};

export type TipoMovimiento = 'deuda' | 'abono';

export type Movimiento = {
  id: string | number;
  cliente_id: string | number;
  tipo: TipoMovimiento;
  monto: number;
  concepto: string | null;
  fecha: string; // YYYY-MM-DD
  fecha_vencimiento: string | null; // YYYY-MM-DD
  created_at: string;
  cuenta_actual?: boolean;
  /** true si se guardó sin conexión y aún no se sube a Supabase. */
  pendiente?: boolean;
  /** Clave estable para listas: no cambia cuando un pendiente se sube al servidor. */
  clave?: string;
};

/** Movimiento guardado en el teléfono que espera subir a Supabase. */
export type MovimientoPendiente = {
  id_local: string;
  cliente_id: string | number;
  tipo: TipoMovimiento;
  monto: number;
  concepto: string | null;
  fecha: string;
  fecha_vencimiento: string | null;
  creado: string; // ISO local
  error?: string | null;
};

export type ReinicioCuenta = {
  cliente_id: string;
  created_at: string;
};

function lanzarError(error: { message: string } | null, accion: string): never {
  throw new Error(`${accion}: ${error?.message ?? 'error desconocido'}`);
}

function esTablaNoDisponible(error: { code?: string; message: string }): boolean {
  const mensaje = error.message.toLowerCase();
  return error.code === '42P01' || error.code === 'PGRST205' ||
    mensaje.includes('reinicios_cuenta') &&
      (mensaje.includes('does not exist') || mensaje.includes('schema cache'));
}

let negocioIdCache: string | number | null = null;

async function obtenerNegocioId(): Promise<string | number> {
  if (negocioIdCache !== null) return negocioIdCache;
  const { data, error } = await supabase.from('negocios').select('id').limit(1);
  if (error) lanzarError(error, 'No se pudo leer tu negocio (corre supabase/schema.sql)');
  if (!data || data.length === 0) {
    throw new Error(
      'No tienes ningún negocio creado. Créalo en Supabase → Table Editor → negocios'
    );
  }
  negocioIdCache = (data[0] as { id: string | number }).id;
  return negocioIdCache;
}

export async function listarClientes(): Promise<Cliente[]> {
  const res = await supabase
    .from('clientes')
    .select('id, nombre, telefono, direccion, dias_credito, pin_usuario, created_at')
    .order('created_at', { ascending: false });
  if (res.error && esErrorColumnaFaltante(res.error)) {
    const compatible = await supabase
      .from('clientes')
      .select('id, nombre, telefono, direccion, pin_usuario, created_at')
      .order('created_at', { ascending: false });
    if (compatible.error) lanzarError(compatible.error, 'No se pudieron cargar los clientes');
    return ((compatible.data ?? []) as Record<string, unknown>[]).map(clienteDesdeFila);
  }
  if (res.error) lanzarError(res.error, 'No se pudieron cargar los clientes');
  return ((res.data ?? []) as Record<string, unknown>[]).map(clienteDesdeFila);
}

function clienteDesdeFila(r: Record<string, unknown>): Cliente {
  return {
    id: r.id as string | number,
    nombre: r.nombre as string,
    telefono: (r.telefono as string | null) ?? null,
    direccion: (r.direccion as string | null) ?? null,
    dias_credito: (r.dias_credito as number | null) ?? null,
    pin_usuario: (r.pin_usuario as string | null) ?? null,
    created_at: r.created_at as string,
  };
}

function esErrorColumnaFaltante(error: { message: string }): boolean {
  const m = error.message.toLowerCase();
  return m.includes('dias_credito') && (m.includes('schema cache') || m.includes('does not exist'));
}

export async function obtenerCliente(clienteId: string | number): Promise<Cliente | null> {
  const res = await supabase
    .from('clientes')
    .select('id, nombre, telefono, direccion, dias_credito, pin_usuario, created_at')
    .eq('id', clienteId)
    .maybeSingle();
  if (res.error && esErrorColumnaFaltante(res.error)) {
    const compatible = await supabase
      .from('clientes')
      .select('id, nombre, telefono, direccion, pin_usuario, created_at')
      .eq('id', clienteId)
      .maybeSingle();
    if (compatible.error) lanzarError(compatible.error, 'No se pudo cargar el cliente');
    if (!compatible.data) return null;
    return clienteDesdeFila(compatible.data as Record<string, unknown>);
  }
  if (res.error) lanzarError(res.error, 'No se pudo cargar el cliente');
  if (!res.data) return null;
  return clienteDesdeFila(res.data as Record<string, unknown>);
}

export async function crearCliente(input: {
  nombre: string;
  contacto?: string;
  direccion?: string;
  dias_credito?: number | null;
  pin_usuario: string;
}): Promise<Cliente> {
  validarPinUsuario(input.pin_usuario);
  await validarPinDisponible(input.pin_usuario);
  const negocio_id = await obtenerNegocioId();
  const base = {
    negocio_id,
    nombre: input.nombre.trim(),
    telefono: input.contacto?.trim() || null,
    direccion: input.direccion?.trim() || null,
    pin_usuario: input.pin_usuario,
  };
  // Intento con dias_credito; si la columna aún no existe en Supabase,
  // reintento sin ella para no bloquear el registro.
  let res = await supabase
    .from('clientes')
    .insert({ ...base, dias_credito: input.dias_credito ?? null })
    .select('*')
    .single();
  if (res.error && esErrorColumnaFaltante(res.error)) {
    res = await supabase.from('clientes').insert(base).select('*').single();
  }
  if (res.error?.code === '23505') {
    throw new Error('Ese código de cliente ya está asignado. Elige otro código de 4 dígitos.');
  }
  if (res.error) lanzarError(res.error, 'No se pudo crear el cliente');
  const r = res.data as Record<string, unknown>;
  return {
    id: r.id as string | number,
    nombre: r.nombre as string,
    telefono: (r.telefono as string | null) ?? null,
    direccion: (r.direccion as string | null) ?? null,
    dias_credito: (r.dias_credito as number | null) ?? null,
    pin_usuario: (r.pin_usuario as string | null) ?? null,
    created_at: r.created_at as string,
  };
}

export async function actualizarCliente(
  clienteId: string | number,
  input: {
    nombre: string;
    contacto?: string;
    direccion?: string;
    dias_credito?: number | null;
    pin_usuario?: string | null;
  }
): Promise<void> {
  if (input.pin_usuario) {
    validarPinUsuario(input.pin_usuario);
    await validarPinDisponible(input.pin_usuario, clienteId);
  }
  const cambios: {
    nombre: string;
    telefono: string | null;
    direccion: string | null;
    dias_credito: number | null;
    pin_usuario?: string | null;
  } = {
    nombre: input.nombre.trim(),
    telefono: input.contacto?.trim() || null,
    direccion: input.direccion?.trim() || null,
    dias_credito: input.dias_credito ?? null,
  };
  if (input.pin_usuario !== undefined) cambios.pin_usuario = input.pin_usuario || null;
  const res = await supabase
    .from('clientes')
    .update(cambios)
    .eq('id', clienteId)
    .select('id')
    .single();
  if (res.error && esErrorColumnaFaltante(res.error)) {
    const cambiosCompatibles = {
      nombre: cambios.nombre,
      telefono: cambios.telefono,
      direccion: cambios.direccion,
      ...(cambios.pin_usuario !== undefined && { pin_usuario: cambios.pin_usuario }),
    };
    const compatible = await supabase
      .from('clientes')
      .update(cambiosCompatibles)
      .eq('id', clienteId)
      .select('id')
      .single();
    if (compatible.error?.code === '23505') {
      throw new Error('Ese código de cliente ya está asignado. Elige otro código de 4 dígitos.');
    }
    if (compatible.error) lanzarError(compatible.error, 'No se pudo actualizar el cliente');
    return;
  }
  if (res.error?.code === '23505') {
    throw new Error('Ese código de cliente ya está asignado. Elige otro código de 4 dígitos.');
  }
  if (res.error) lanzarError(res.error, 'No se pudo actualizar el cliente');
}

function validarPinUsuario(pin: string): void {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error('El código de cliente debe contener exactamente 4 dígitos.');
  }
}

async function validarPinDisponible(
  pin: string,
  excluirClienteId?: string | number
): Promise<void> {
  let consulta = supabase
    .from('clientes')
    .select('id')
    .eq('pin_usuario', pin);
  if (excluirClienteId !== undefined) consulta = consulta.neq('id', excluirClienteId);
  const { data, error } = await consulta.maybeSingle();
  if (error) lanzarError(error, 'No se pudo comprobar si el código está disponible');
  if (data) throw new Error('Ese código de cliente ya está asignado. Elige otro código.');
}

export async function listarMovimientos(clienteId: string | number): Promise<Movimiento[]> {
  const [movimientos, reinicio] = await Promise.all([
    supabase
      .from('movimientos')
      .select('id, cliente_id, tipo, monto, concepto, fecha, fecha_vencimiento, created_at')
      .eq('cliente_id', clienteId)
      .order('created_at', { ascending: false })
      .order('fecha', { ascending: false }),
    obtenerUltimoReinicio(clienteId),
  ]);
  if (movimientos.error) lanzarError(movimientos.error, 'No se pudieron cargar los movimientos');
  const desde = reinicio?.created_at;
  return ((movimientos.data ?? []) as Movimiento[]).map((m) => ({
    ...m,
    monto: Number(m.monto),
    cuenta_actual: !desde || m.created_at > desde,
  }));
}

// Supabase devuelve como máximo 1000 filas por consulta: hay que pedir por páginas.
const TAM_PAGINA = 1000;

async function leerTodosLosMovimientos(): Promise<Movimiento[]> {
  const todos: Movimiento[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await supabase
      .from('movimientos')
      .select('id, cliente_id, tipo, monto, concepto, fecha, fecha_vencimiento, created_at')
      .order('id', { ascending: true })
      .range(desde, desde + TAM_PAGINA - 1);
    if (error) lanzarError(error, 'No se pudieron cargar los movimientos');
    const pagina = (data ?? []) as Movimiento[];
    todos.push(...pagina);
    if (pagina.length < TAM_PAGINA) return todos;
  }
}

const COLUMNAS_MOV = 'id, cliente_id, tipo, monto, concepto, fecha, fecha_vencimiento, created_at';

/**
 * Lee movimientos por páginas, ordenados por fecha de creación.
 * Con `desdeISO` solo trae los creados desde ese momento (sincronización incremental).
 */
export async function leerMovimientosCrudos(desdeISO?: string | null): Promise<Movimiento[]> {
  const todos: Movimiento[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    let consulta = supabase.from('movimientos').select(COLUMNAS_MOV);
    if (desdeISO) consulta = consulta.gte('created_at', desdeISO);
    const { data, error } = await consulta
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(desde, desde + TAM_PAGINA - 1);
    if (error) lanzarError(error, 'No se pudieron cargar los movimientos');
    const pagina = ((data ?? []) as Movimiento[]).map((m) => ({ ...m, monto: Number(m.monto) }));
    todos.push(...pagina);
    if (pagina.length < TAM_PAGINA) return todos;
  }
}

// null = aún no se sabe si la tabla tiene la columna id_local (ver supabase/schema.sql).
let soportaIdLocal: boolean | null = null;

function esErrorIdLocal(error: { code?: string; message: string }): boolean {
  const m = error.message.toLowerCase();
  return (
    (m.includes('id_local') && (m.includes('schema cache') || m.includes('does not exist'))) ||
    error.code === '42P10' ||
    m.includes('on conflict')
  );
}

/**
 * Sube un movimiento guardado sin conexión. Usa `id_local` para que, si se reintenta,
 * no se duplique. Devuelve la fila creada (o null si ya existía).
 */
export async function subirMovimientoPendiente(p: MovimientoPendiente): Promise<Movimiento | null> {
  const negocio_id = await obtenerNegocioId();
  const fila = {
    negocio_id,
    cliente_id: p.cliente_id,
    tipo: p.tipo,
    monto: p.monto,
    concepto: p.concepto?.trim() || null,
    fecha: p.fecha,
    fecha_vencimiento: p.fecha_vencimiento ?? null,
  };
  const normalizar = (r: Movimiento): Movimiento => ({ ...r, monto: Number(r.monto) });

  if (soportaIdLocal !== false) {
    const res = await supabase
      .from('movimientos')
      .upsert({ ...fila, id_local: p.id_local }, { onConflict: 'id_local', ignoreDuplicates: true })
      .select(COLUMNAS_MOV);
    if (!res.error) {
      soportaIdLocal = true;
      const r = (res.data ?? [])[0] as Movimiento | undefined;
      return r ? normalizar(r) : null;
    }
    if (!esErrorIdLocal(res.error)) lanzarError(res.error, 'No se pudo guardar el movimiento');
    soportaIdLocal = false;
  }

  const { data, error } = await supabase.from('movimientos').insert(fila).select(COLUMNAS_MOV).single();
  if (error) lanzarError(error, 'No se pudo guardar el movimiento');
  return normalizar(data as Movimiento);
}

/** true si el error es por falta de internet o porque el servidor no respondió a tiempo. */
export function esErrorDeRed(e: unknown): boolean {
  const mensaje = (e instanceof Error ? `${e.name} ${e.message}` : String(e)).toLowerCase();
  return /network request failed|failed to fetch|networkerror|network error|abort|timeout|timed out|sin respuesta/.test(
    mensaje
  );
}

export async function leerTodosLosReinicios(): Promise<ReinicioCuenta[]> {
  const todos: ReinicioCuenta[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await supabase
      .from('reinicios_cuenta')
      .select('cliente_id, created_at')
      .order('created_at', { ascending: false })
      .range(desde, desde + TAM_PAGINA - 1);
    if (error && esTablaNoDisponible(error)) return [];
    if (error) lanzarError(error, 'No se pudieron cargar los ajustes de cuenta');
    const pagina = (data ?? []) as ReinicioCuenta[];
    todos.push(...pagina);
    if (pagina.length < TAM_PAGINA) return todos;
  }
}

export async function listarTodosMovimientos(): Promise<Movimiento[]> {
  const [movimientos, reinicios] = await Promise.all([
    leerTodosLosMovimientos(),
    leerTodosLosReinicios(),
  ]);
  const ultimoReinicio = new Map<string, string>();
  for (const reinicio of reinicios) {
    const clienteId = String(reinicio.cliente_id);
    if (!ultimoReinicio.has(clienteId)) ultimoReinicio.set(clienteId, reinicio.created_at);
  }
  return movimientos.map((m) => {
    const desde = ultimoReinicio.get(String(m.cliente_id));
    return {
      ...m,
      monto: Number(m.monto),
      cuenta_actual: !desde || m.created_at > desde,
    };
  });
}

async function obtenerUltimoReinicio(
  clienteId: string | number
): Promise<ReinicioCuenta | null> {
  const { data, error } = await supabase
    .from('reinicios_cuenta')
    .select('cliente_id, created_at')
    .eq('cliente_id', String(clienteId))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error && esTablaNoDisponible(error)) return null;
  if (error) lanzarError(error, 'No se pudo cargar el ajuste de cuenta');
  return data as ReinicioCuenta | null;
}

export async function igualarCuentaACero(clienteId: string | number): Promise<void> {
  const { error } = await supabase
    .from('reinicios_cuenta')
    .insert({ cliente_id: String(clienteId) });
  if (error && esTablaNoDisponible(error)) {
    throw new Error('Para activar «A cero», ejecuta primero supabase/schema.sql en el SQL Editor de Supabase.');
  }
  if (error) lanzarError(error, 'No se pudo igualar a cero la cuenta');
}

/** Borra un cliente COMPLETO: primero sus movimientos, luego el cliente. */
export async function eliminarCliente(clienteId: string | number): Promise<void> {
  const delReinicios = await supabase
    .from('reinicios_cuenta')
    .delete()
    .eq('cliente_id', String(clienteId));
  if (delReinicios.error && !esTablaNoDisponible(delReinicios.error)) {
    lanzarError(delReinicios.error, 'No se pudieron borrar los ajustes de cuenta');
  }
  const delMovs = await supabase.from('movimientos').delete().eq('cliente_id', clienteId);
  if (delMovs.error) lanzarError(delMovs.error, 'No se pudieron borrar sus movimientos');
  const delCli = await supabase.from('clientes').delete().eq('id', clienteId);
  if (delCli.error) lanzarError(delCli.error, 'No se pudo borrar el cliente');
}

export async function crearMovimiento(input: {
  cliente_id: string | number;
  tipo: TipoMovimiento;
  monto: number;
  concepto?: string;
  fecha: string; // YYYY-MM-DD
  fecha_vencimiento?: string | null;
}): Promise<Movimiento> {
  const negocio_id = await obtenerNegocioId();
  const { data, error } = await supabase
    .from('movimientos')
    .insert({
      negocio_id,
      cliente_id: input.cliente_id,
      tipo: input.tipo,
      monto: input.monto,
      concepto: input.concepto?.trim() || null,
      fecha: input.fecha,
      fecha_vencimiento: input.fecha_vencimiento ?? null,
    })
    .select('id, cliente_id, tipo, monto, concepto, fecha, fecha_vencimiento, created_at')
    .single();
  if (error) lanzarError(error, 'No se pudo guardar el movimiento');
  return { ...(data as Movimiento), monto: Number((data as Movimiento).monto) };
}

// ---------- Cálculos ----------

export function saldoDe(movs: Movimiento[]): number {
  return movs
    .filter((m) => m.cuenta_actual !== false)
    .reduce((acc, m) => acc + (m.tipo === 'deuda' ? m.monto : -m.monto), 0);
}

export function hoyISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function esVencido(fechaVenc: string | null | undefined): boolean {
  if (!fechaVenc) return false;
  return fechaVenc < hoyISO();
}

/**
 * Vencimiento efectivo de un movimiento:
 * 1) fecha_vencimiento explícita si existe,
 * 2) si es deuda: fecha + días de crédito del cliente,
 * 3) los abonos nunca vencen.
 */
export function vencimientoDe(m: Movimiento, diasCredito?: number | null): string | null {
  if (m.fecha_vencimiento) return m.fecha_vencimiento;
  if (m.tipo !== 'deuda' || !diasCredito || diasCredito <= 0) return null;
  return sumarDiasISO(m.fecha, diasCredito);
}

export function hayVencido(movs: Movimiento[], diasCredito?: number | null): boolean {
  return saldoDe(movs) > 0 && esVencido(vencimientoCuenta(movs, diasCredito));
}

/** Días de atraso desde el primer movimiento del ciclo actual (0 si no vence). */
export function diasDeAtraso(movs: Movimiento[], diasCredito?: number | null): number {
  const hoy = hoyISO();
  const vencimiento = vencimientoCuenta(movs, diasCredito);
  if (!vencimiento || vencimiento >= hoy || saldoDe(movs) <= 0) return 0;
  const [y1, m1, d1] = vencimiento.split('-').map(Number);
  const [y2, m2, d2] = hoy.split('-').map(Number);
  return (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000;
}

/** Próximo vencimiento futuro (null si no hay). */
export function proximoVence(
  movs: Movimiento[],
  diasCredito?: number | null
): string | null {
  const hoy = hoyISO();
  const vencimiento = vencimientoCuenta(movs, diasCredito);
  return saldoDe(movs) > 0 && vencimiento !== null && vencimiento >= hoy
    ? vencimiento
    : null;
}

/**
 * Movimientos del ciclo de crédito vigente, en orden cronológico.
 * Un ciclo termina cuando la cuenta queda en cero (o a favor del cliente),
 * ya sea con «A cero» o porque los abonos cubrieron toda la deuda.
 * El siguiente movimiento inicia un ciclo nuevo y los días de crédito
 * vuelven a contar desde ahí.
 */
export function cicloActual(movs: Movimiento[]): Movimiento[] {
  const actuales = movs
    .filter((m) => m.cuenta_actual !== false)
    .slice()
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.created_at.localeCompare(b.created_at));
  let inicio = 0;
  let saldo = 0;
  actuales.forEach((m, i) => {
    saldo += m.tipo === 'deuda' ? m.monto : -m.monto;
    // Medio centavo de tolerancia por redondeos de decimales.
    if (saldo <= 0.005) inicio = i + 1;
  });
  return actuales.slice(inicio);
}

function vencimientoCuenta(
  movs: Movimiento[],
  diasCredito?: number | null
): string | null {
  if (!diasCredito || diasCredito <= 0) return null;
  const primero = cicloActual(movs)[0];
  if (!primero) return null;
  return primero.fecha_vencimiento ?? sumarDiasISO(primero.fecha, diasCredito);
}

/** "2026-10-12" → Date local sin problemas de zona horaria. */
export function sumarDiasISO(baseISO: string, dias: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const f = new Date(y, m - 1, d + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

/** "05/10/2026" → "2026-10-05" (null si inválido). */
export function isoDeDMA(texto: string): string | null {
  const m = texto.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  let [, d, mo, y] = m;
  if (y.length === 2) y = `20${y}`;
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const f = new Date(Number(y), Number(mo) - 1, Number(d));
  if (f.getFullYear() !== Number(y) || f.getMonth() !== Number(mo) - 1 || f.getDate() !== Number(d)) {
    return null;
  }
  return iso;
}

/** "2026-10-05" → "05/10/2026". */
export function dmaDeISO(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** "2026-10-03" → "03 oct • 2026". */
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function formatearFecha(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')} ${MESES[m - 1]} • ${y}`;
}

/** "2026-10-12" → "Vence 12 oct". */
export function etiquetaVence(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  return `Vence ${d} ${MESES[m - 1]}`;
}

export function formatoLempiras(valor: number): string {
  const abs = Math.abs(valor);
  const entero = Math.floor(abs).toLocaleString('en-US');
  const dec = Math.round((abs - Math.floor(abs)) * 100)
    .toString()
    .padStart(2, '0');
  return `L ${entero}.${dec}`;
}
