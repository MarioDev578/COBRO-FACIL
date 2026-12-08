import type { Cliente } from './cobros';

export type TipoOrden = 'deuda' | 'abono';

export type OrdenVoz = {
  texto: string;
  tipo: TipoOrden | null;
  monto: number | null;
  cliente: Cliente | null;
  candidatas: Cliente[];
};

const PALABRAS_DEUDA = [
  'fiado', 'fiada', 'fiados', 'fiadas', 'fiale', 'fiar', 'fiame',
  'deuda', 'debe', 'deben', 'anota', 'anotale', 'anotame', 'apunta',
  'prestamo', 'presta', 'vendido', 'venta',
];

const PALABRAS_ABONO = [
  'abono', 'abona', 'abonan', 'pago', 'paga', 'pagan', 'pagaron',
  'recibi', 'recibio', 'entrego', 'entregaron', 'dio', 'dieron',
];

const RELLENO = new Set([
  'le', 'les', 'el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'a', 'al',
  'para', 'por', 'con', 'que', 'en', 'y', 'lempiras', 'lps', 'pesos', 'porfavor',
  'favor', 'este', 'esta', 'este', 'mi', 'su', 'se', 'me',
]);

const UNIDADES: Record<string, number> = {
  cero: 0, uno: 1, una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
  veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30,
  cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200,
  trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600,
  setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000,
};

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function palabrasANumero(tokens: string[]): number | null {
  let total = 0;
  let actual = 0;
  let usadas = 0;
  for (const t of tokens) {
    if (t === 'y') continue;
    const v = UNIDADES[t];
    if (v === undefined) break;
    usadas++;
    if (v === 1000) {
      actual = actual === 0 ? 1000 : actual * 1000;
      total += actual;
      actual = 0;
    } else if (v === 100) {
      actual = actual === 0 ? 100 : actual * 100;
    } else {
      actual += v;
    }
  }
  if (usadas === 0) return null;
  return total + actual;
}

function extraerMonto(tokens: string[]): { monto: number | null; resto: string[] } {
  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(/^(\d+)([.,](\d+))?$/);
    if (m) {
      const ent = Number(m[1]);
      const dec = m[3] ? Number(`0.${m[3]}`) : 0;
      const resto = [...tokens];
      resto.splice(i, 1);
      return { monto: ent + dec, resto };
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    const n = palabrasANumero(tokens.slice(i));
    if (n !== null && n > 0) {
      let j = i;
      while (j < tokens.length && (UNIDADES[tokens[j]] !== undefined || tokens[j] === 'y')) j++;
      const resto = [...tokens.slice(0, i), ...tokens.slice(j)];
      return { monto: n, resto };
    }
  }
  return { monto: null, resto: tokens };
}

function distancia(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function puntajeNombre(busqueda: string, nombre: string): number {
  if (!busqueda) return -1;
  if (nombre === busqueda) return 100;
  if (nombre.startsWith(busqueda)) return 80;
  if (nombre.includes(busqueda)) return 60;
  if (busqueda.length >= 4 && nombre.length >= 4) {
    const d = distancia(busqueda, nombre);
    if (d <= 2) return 40 - d * 10;
    const partes = nombre.split(' ');
    for (const p of partes) {
      if (p === busqueda) return 90;
      if (p.startsWith(busqueda) && busqueda.length >= 3) return 70;
      if (busqueda.length >= 4 && distancia(busqueda, p) <= 1) return 35;
    }
  }
  return -1;
}

export function interpretarOrden(texto: string, clientes: Cliente[]): OrdenVoz {
  const limpio = normalizar(texto);
  const tokens = limpio.split(' ').filter(Boolean);

  let tipo: TipoOrden | null = null;
  let posTipo = -1;
  tokens.forEach((t, i) => {
    if (tipo !== null) return;
    if (PALABRAS_DEUDA.includes(t)) {
      tipo = 'deuda';
      posTipo = i;
    } else if (PALABRAS_ABONO.includes(t)) {
      tipo = 'abono';
      posTipo = i;
    }
  });

  const sinTipo =
    posTipo >= 0 ? [...tokens.slice(0, posTipo), ...tokens.slice(posTipo + 1)] : tokens;
  const { monto, resto } = extraerMonto(sinTipo);
  const nombre = resto.filter((t) => !RELLENO.has(t)).join(' ');

  let mejor: Cliente | null = null;
  let mejorPuntaje = -1;
  const ranked: { c: Cliente; p: number }[] = [];
  for (const c of clientes) {
    const p = puntajeNombre(nombre, normalizar(c.nombre));
    if (p > 0) ranked.push({ c, p });
    if (p > mejorPuntaje) {
      mejorPuntaje = p;
      mejor = c;
    }
  }
  ranked.sort((a, b) => b.p - a.p);
  const candidatas = ranked.slice(0, 2).map((r) => r.c);
  const ambigua = ranked.length > 1 && ranked[0].p === ranked[1].p;

  return {
    texto: texto.trim(),
    tipo,
    monto,
    cliente: ambigua ? null : mejor,
    candidatas: ambigua ? candidatas : mejor ? [mejor] : [],
  };
}
