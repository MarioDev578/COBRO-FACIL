import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import crearQR from 'qrcode-generator';
import type { Cliente } from './cobros';

/** Página pública donde el cliente consulta su saldo (GitHub Pages, gratis). */
export const URL_CONSULTA = 'https://mariodev578.github.io/COBRO-FACIL/';

// ---------- Datos que el negocio quiere en la tarjeta ----------

export type ConfigTarjeta = {
  negocio: string;
  telefono: string;
  direccion: string;
  mensaje: string;
};

const CLAVE_CONFIG = 'cobrofacil_tarjeta_v1';

export const CONFIG_INICIAL: ConfigTarjeta = {
  negocio: 'Mi negocio',
  telefono: '',
  direccion: '',
  mensaje: 'Escanea el código para ver tu saldo.',
};

let config: ConfigTarjeta = CONFIG_INICIAL;
let cargada = false;
const oyentes = new Set<() => void>();

function avisar() {
  oyentes.forEach((o) => o());
}

async function cargarConfig() {
  if (cargada) return;
  cargada = true;
  try {
    const crudo = await AsyncStorage.getItem(CLAVE_CONFIG);
    if (crudo) {
      config = { ...CONFIG_INICIAL, ...(JSON.parse(crudo) as Partial<ConfigTarjeta>) };
      avisar();
    }
  } catch {
    // Si falla la lectura se usan los valores iniciales.
  }
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  void cargarConfig();
  return () => {
    oyentes.delete(oyente);
  };
}

const leerConfig = () => config;

/** Configuración de la tarjeta, compartida por toda la app. */
export function useConfigTarjeta(): ConfigTarjeta {
  return useSyncExternalStore(suscribir, leerConfig);
}

export async function guardarConfigTarjeta(nueva: ConfigTarjeta): Promise<void> {
  config = {
    negocio: nueva.negocio.trim(),
    telefono: nueva.telefono.trim(),
    direccion: nueva.direccion.trim(),
    mensaje: nueva.mensaje.trim(),
  };
  cargada = true;
  avisar();
  await AsyncStorage.setItem(CLAVE_CONFIG, JSON.stringify(config));
}

// ---------- Contenido del QR ----------

/**
 * Texto que lleva el QR de cada cliente. Sirve para dos cosas:
 * - Con la app: `?c=<id>` identifica al cliente para agregarle movimientos.
 * - Con la cámara normal del cliente: abre la página web y, si tiene código,
 *   `#1234` muestra su saldo directo.
 */
export function textoQRCliente(cliente: Pick<Cliente, 'id' | 'pin_usuario'>): string {
  const id = encodeURIComponent(String(cliente.id));
  const pin = cliente.pin_usuario && /^\d{4}$/.test(cliente.pin_usuario) ? `#${cliente.pin_usuario}` : '';
  return `${URL_CONSULTA}?c=${id}${pin}`;
}

/** Encuentra al cliente de un QR escaneado. Devuelve null si el QR no es de esta app. */
export function clienteDeQR(data: string, clientes: Cliente[]): Cliente | null {
  const texto = data.trim();
  const porId = (id: string) => clientes.find((c) => String(c.id) === id) ?? null;

  const mId = texto.match(/[?&]c=([^&#\s]+)/);
  if (mId) {
    const c = porId(decodeURIComponent(mId[1]));
    if (c) return c;
  }
  const mApp = texto.match(/^cobrofacil:\/\/cliente\/([^/?#\s]+)/i);
  if (mApp) {
    const c = porId(decodeURIComponent(mApp[1]));
    if (c) return c;
  }
  // Respaldo: QR de la página con solo el código (…/#1234).
  const mPin = texto.match(/#(\d{4})$/);
  if (mPin && texto.toLowerCase().startsWith(URL_CONSULTA.toLowerCase())) {
    return clientes.find((c) => c.pin_usuario === mPin[1]) ?? null;
  }
  return null;
}

// ---------- Dibujo del QR ----------

export type MatrizQR = boolean[][];

export function matrizQR(texto: string): MatrizQR {
  const qr = crearQR(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const filas: MatrizQR = [];
  for (let r = 0; r < n; r++) {
    const fila: boolean[] = [];
    for (let c = 0; c < n; c++) fila.push(qr.isDark(r, c));
    filas.push(fila);
  }
  return filas;
}

/** SVG del QR con margen de 4 módulos (lo que piden los lectores). */
export function svgQR(texto: string, color = '#0C5B37'): string {
  const m = matrizQR(texto);
  const n = m.length;
  const margen = 4;
  const total = n + margen * 2;
  let d = '';
  m.forEach((fila, r) => {
    let c = 0;
    while (c < n) {
      if (!fila[c]) {
        c++;
        continue;
      }
      const inicio = c;
      while (c < n && fila[c]) c++;
      d += `M${inicio + margen} ${r + margen}h${c - inicio}v1h-${c - inicio}z`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
}

// ---------- Tarjeta imprimible ----------

function esc(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Una tarjeta del tamaño de una tarjeta de presentación (85,6 × 54 mm). */
function htmlUnaTarjeta(cliente: Cliente, cfg: ConfigTarjeta): string {
  const extras = [cfg.telefono && `☎ ${esc(cfg.telefono)}`, cfg.direccion && esc(cfg.direccion)]
    .filter(Boolean)
    .map((l) => `<div class="extra">${l}</div>`)
    .join('');
  return `
  <div class="tarjeta">
    <div class="izq">
      <div class="negocio">${esc(cfg.negocio || 'Mi negocio')}</div>
      ${extras}
      <div class="sep"></div>
      <div class="et">CLIENTE</div>
      <div class="cliente">${esc(cliente.nombre)}</div>
      ${cliente.pin_usuario ? `<div class="codigo">Código: <b>${esc(cliente.pin_usuario)}</b></div>` : ''}
      ${cfg.mensaje ? `<div class="mensaje">${esc(cfg.mensaje)}</div>` : ''}
    </div>
    <div class="der">${svgQR(textoQRCliente(cliente))}</div>
  </div>`;
}

/** Hoja A4 con varias copias de la tarjeta, lista para imprimir y recortar. */
export function htmlTarjetas(cliente: Cliente, cfg: ConfigTarjeta, copias = 8): string {
  const tarjetas = Array.from({ length: copias }, () => htmlUnaTarjeta(cliente, cfg)).join('');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Helvetica, Arial, sans-serif; color: #111; }
  .hoja { display: flex; flex-wrap: wrap; gap: 6mm; justify-content: center; }
  .tarjeta { width: 85.6mm; height: 54mm; border: 0.3mm dashed #9AA3A0; border-radius: 3mm;
    display: flex; padding: 4mm; page-break-inside: avoid; overflow: hidden;
    border-left: 2.5mm solid #137846; }
  .izq { flex: 1; display: flex; flex-direction: column; min-width: 0; padding-right: 2mm; }
  .der { width: 34mm; display: flex; align-items: center; justify-content: center; }
  .der svg { width: 34mm; height: 34mm; }
  .negocio { font-size: 13pt; font-weight: 800; color: #0C5B37; line-height: 1.1; }
  .extra { font-size: 7pt; color: #444; margin-top: 0.6mm; }
  .sep { height: 0.3mm; background: #DDE3E1; margin: 2mm 0; }
  .et { font-size: 6pt; letter-spacing: 0.4mm; color: #6B7472; font-weight: 700; }
  .cliente { font-size: 11pt; font-weight: 800; line-height: 1.15; }
  .codigo { font-size: 8pt; color: #333; margin-top: 0.8mm; }
  .mensaje { font-size: 6.5pt; color: #6B7472; margin-top: auto; }
</style></head><body><div class="hoja">${tarjetas}</div></body></html>`;
}

/** Genera el PDF de la tarjeta y abre el menú para compartir (WhatsApp, imprimir, guardar…). */
export async function compartirTarjeta(cliente: Cliente, cfg: ConfigTarjeta): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: htmlTarjetas(cliente, cfg) });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Compartir no está disponible en este teléfono');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `Tarjeta de ${cliente.nombre}`,
    UTI: 'com.adobe.pdf',
  });
}

/** Manda la hoja de tarjetas directo a una impresora. */
export async function imprimirTarjeta(cliente: Cliente, cfg: ConfigTarjeta): Promise<void> {
  await Print.printAsync({ html: htmlTarjetas(cliente, cfg) });
}
