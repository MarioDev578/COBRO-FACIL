import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as FileSystem from 'expo-file-system/legacy';
import {
  formatearFecha,
  formatoLempiras,
  type Cliente,
  type Movimiento,
} from './cobros';
import { crearExcelBase64, type CeldaExcel, type HojaExcel } from './excel';

const { StorageAccessFramework } = FileSystem;
const CLAVE_CARPETA = 'respaldo_carpeta_uri';

export type FilaRespaldo = {
  cliente: Cliente;
  movs: Movimiento[];
  saldo: number;
};

function esc(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nombreBase(): string {
  const d = new Date();
  const f = (n: number) => String(n).padStart(2, '0');
  return `cobrofacil-respaldo-${d.getFullYear()}${f(d.getMonth() + 1)}${f(d.getDate())}-${f(d.getHours())}${f(d.getMinutes())}`;
}

export function htmlRespaldo(filas: FilaRespaldo[], total: number, fechaHoy: string): string {
  const bloques = filas
    .map(
      ({ cliente, movs, saldo }) => `
      <div class="cli">
        <div class="cli-head">
          <strong>${esc(cliente.nombre)}</strong>
          <span>${esc(formatoLempiras(saldo))}</span>
        </div>
        ${cliente.telefono ? `<div class="tel">${esc(cliente.telefono)}</div>` : ''}
        <table>
          ${movs
            .map((m) => {
              const esDeuda = m.tipo === 'deuda';
              return `<tr>
                <td>${esc(formatearFecha(m.fecha))}</td>
                <td>${esc(m.concepto || (esDeuda ? 'Deuda' : 'Abono'))}</td>
                <td style="text-align:right;color:${esDeuda ? '#C0392B' : '#0C5B37'}">
                  ${esDeuda ? '+' : '−'} ${esc(formatoLempiras(m.monto))}
                </td>
              </tr>`;
            })
            .join('')}
        </table>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  body { font-family: Helvetica, Arial, sans-serif; padding: 32px; color: #111; }
  h1 { color: #137846; margin: 0; }
  .sub { color: #666; margin: 4px 0 20px; }
  .total-box { background: #137846; color: #fff; border-radius: 12px; padding: 20px; margin-bottom: 20px; }
  .total-box .et { font-size: 12px; letter-spacing: 1px; opacity: .85; }
  .total-box .monto { font-size: 32px; font-weight: bold; margin-top: 4px; }
  .cli { margin-bottom: 24px; page-break-inside: avoid; }
  .cli-head { display: flex; justify-content: space-between; font-size: 17px;
    border-bottom: 2px solid #137846; padding-bottom: 4px; }
  .tel { color: #666; font-size: 13px; margin: 2px 0 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td { border-bottom: 1px solid #eee; padding: 6px 4px; }
</style></head><body>
  <h1>CobroFácil — Copia de seguridad</h1>
  <p class="sub">${esc(fechaHoy)} • ${filas.length} cliente${filas.length === 1 ? '' : 's'}</p>
  <div class="total-box">
    <div class="et">TOTAL POR COBRAR</div>
    <div class="monto">${esc(formatoLempiras(total))}</div>
  </div>
  ${bloques || '<p>Sin clientes registrados.</p>'}
</body></html>`;
}

/**
 * Genera el PDF del respaldo y lo guarda automáticamente, sin diálogos.
 * Android: carpeta elegida una sola vez (se recuerda). iOS: documentos de la app.
 * Devuelve el nombre del archivo guardado.
 */
export async function descargarRespaldoPDF(
  filas: FilaRespaldo[],
  total: number,
  fechaHoy: string
): Promise<string> {
  const base = nombreBase();

  if (Platform.OS === 'android') {
    let carpeta = await AsyncStorage.getItem(CLAVE_CARPETA);
    if (!carpeta) {
      const permiso = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permiso.granted || !('directoryUri' in permiso)) {
        throw new Error('Permiso de carpeta denegado');
      }
      carpeta = permiso.directoryUri;
      await AsyncStorage.setItem(CLAVE_CARPETA, carpeta);
    }
    const { base64 } = await Print.printToFileAsync({
      html: htmlRespaldo(filas, total, fechaHoy),
      base64: true,
    });
    if (!base64) throw new Error('No se pudo generar el PDF');
    const archivo = await StorageAccessFramework.createFileAsync(
      carpeta,
      base,
      'application/pdf'
    );
    await FileSystem.writeAsStringAsync(archivo, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return `${base}.pdf`;
  }

  const { uri } = await Print.printToFileAsync({
    html: htmlRespaldo(filas, total, fechaHoy),
  });
  const destino = `${FileSystem.documentDirectory}${base}.pdf`;
  await FileSystem.copyAsync({ from: uri, to: destino });
  return `${base}.pdf`;
}

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Hoja con nombre completo, teléfono y deuda de cada cliente (mayor deuda primero). */
export function hojaRespaldo(filas: FilaRespaldo[], total: number): HojaExcel {
  const ordenadas = filas
    .slice()
    .sort((a, b) => b.saldo - a.saldo || a.cliente.nombre.localeCompare(b.cliente.nombre));
  return {
    nombre: 'Clientes',
    anchos: [34, 18, 16],
    filas: [
      [
        { tipo: 'texto', valor: 'Nombre completo', negrita: true },
        { tipo: 'texto', valor: 'Teléfono', negrita: true },
        { tipo: 'texto', valor: 'Deuda', negrita: true },
      ],
      ...ordenadas.map(({ cliente, saldo }): CeldaExcel[] => [
        { tipo: 'texto', valor: cliente.nombre },
        { tipo: 'texto', valor: cliente.telefono ?? '' },
        { tipo: 'dinero', valor: saldo },
      ]),
      [
        { tipo: 'texto', valor: 'TOTAL POR COBRAR', negrita: true },
        { tipo: 'texto', valor: '' },
        { tipo: 'dinero', valor: total, negrita: true },
      ],
    ],
  };
}

/**
 * Genera el Excel (.xlsx) del respaldo y lo guarda en la misma carpeta que el PDF.
 * Devuelve el nombre del archivo guardado.
 */
export async function descargarRespaldoExcel(
  filas: FilaRespaldo[],
  total: number
): Promise<string> {
  const base = nombreBase();
  const contenido = crearExcelBase64(hojaRespaldo(filas, total));

  if (Platform.OS === 'android') {
    let carpeta = await AsyncStorage.getItem(CLAVE_CARPETA);
    if (!carpeta) {
      const permiso = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permiso.granted || !('directoryUri' in permiso)) {
        throw new Error('Permiso de carpeta denegado');
      }
      carpeta = permiso.directoryUri;
      await AsyncStorage.setItem(CLAVE_CARPETA, carpeta);
    }
    const archivo = await StorageAccessFramework.createFileAsync(carpeta, base, MIME_XLSX);
    await FileSystem.writeAsStringAsync(archivo, contenido, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return `${base}.xlsx`;
  }

  const destino = `${FileSystem.documentDirectory}${base}.xlsx`;
  await FileSystem.writeAsStringAsync(destino, contenido, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `${base}.xlsx`;
}

/**
 * Guarda un archivo (en base64) en la carpeta de respaldos elegida por el usuario.
 * Android: la misma carpeta del PDF y del Excel. iOS: documentos de la app.
 * Devuelve el nombre del archivo guardado.
 */
export async function guardarArchivoEnCarpeta(
  base: string,
  base64: string,
  mime: string,
  extension: string
): Promise<string> {
  if (Platform.OS === 'android') {
    let carpeta = await AsyncStorage.getItem(CLAVE_CARPETA);
    if (!carpeta) {
      const permiso = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permiso.granted || !('directoryUri' in permiso)) {
        throw new Error('Permiso de carpeta denegado');
      }
      carpeta = permiso.directoryUri;
      await AsyncStorage.setItem(CLAVE_CARPETA, carpeta);
    }
    const archivo = await StorageAccessFramework.createFileAsync(carpeta, base, mime);
    await FileSystem.writeAsStringAsync(archivo, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return `${base}.${extension}`;
  }
  const destino = `${FileSystem.documentDirectory}${base}.${extension}`;
  await FileSystem.writeAsStringAsync(destino, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `${base}.${extension}`;
}
