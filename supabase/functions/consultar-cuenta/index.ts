import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

type MovimientoRow = {
  id: string | number;
  tipo: 'deuda' | 'abono';
  monto: number | string;
  concepto: string | null;
  fecha: string;
  created_at: string;
};

function respuesta(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return respuesta(405, { error: 'Método no permitido.' });
  }

  let body: { pin?: unknown };
  try {
    body = await request.json();
  } catch {
    return respuesta(400, { error: 'Escribe el código de 4 dígitos.' });
  }

  const pin = typeof body.pin === 'string' ? body.pin : '';
  if (!/^\d{4}$/.test(pin)) {
    return respuesta(400, { error: 'Escribe el código de 4 dígitos.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return respuesta(500, { error: 'El servicio de consulta no está configurado.' });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const forwardedFor = request.headers.get('x-forwarded-for');
  const clientIp =
    request.headers.get('cf-connecting-ip') ??
    (forwardedFor ? forwardedFor.split(',').at(-1)?.trim() : null) ??
    'unknown';

  const [ipKey, pinKey] = await Promise.all([
    sha256(`ip:${clientIp}:${serviceRoleKey}`),
    sha256(`pin:${pin}:${serviceRoleKey}`),
  ]);
  const { data: allowed, error: rateError } = await supabase.rpc(
    'registrar_intento_consulta_pin',
    { p_ip_key: ipKey, p_pin_key: pinKey }
  );
  if (rateError) {
    console.error('PIN rate limiter failed:', rateError.code ?? 'unknown');
    return respuesta(503, { error: 'No se pudo verificar el código. Inténtalo más tarde.' });
  }
  if (allowed !== true) {
    return respuesta(429, { error: 'Demasiados intentos. Inténtalo más tarde.' });
  }

  const { data: cliente, error: clienteError } = await supabase
    .from('clientes')
    .select('id, nombre')
    .eq('pin_usuario', pin)
    .maybeSingle();
  if (clienteError) {
    console.error('Client lookup failed:', clienteError.code ?? 'unknown');
    return respuesta(503, { error: 'No se pudo consultar la cuenta. Inténtalo más tarde.' });
  }
  if (!cliente) {
    return respuesta(404, { error: 'Código no encontrado. Revisa los 4 dígitos e inténtalo de nuevo.' });
  }

  const [movimientosResult, reinicioResult] = await Promise.all([
    supabase
      .from('movimientos')
      .select('id, tipo, monto, concepto, fecha, created_at')
      .eq('cliente_id', cliente.id)
      .order('created_at', { ascending: false })
      .order('fecha', { ascending: false }),
    supabase
      .from('reinicios_cuenta')
      .select('created_at')
      .eq('cliente_id', String(cliente.id))
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (movimientosResult.error || reinicioResult.error) {
    console.error(
      'Account data lookup failed:',
      movimientosResult.error?.code ?? reinicioResult.error?.code ?? 'unknown'
    );
    return respuesta(503, { error: 'No se pudo consultar la cuenta. Inténtalo más tarde.' });
  }

  const desde = reinicioResult.data?.created_at;
  const movimientos = (movimientosResult.data ?? []) as MovimientoRow[];
  const saldo = movimientos.reduce((total, movimiento) => {
    if (desde && movimiento.created_at <= desde) return total;
    const monto = Number(movimiento.monto);
    return total + (movimiento.tipo === 'deuda' ? monto : -monto);
  }, 0);

  return respuesta(200, {
    nombre: cliente.nombre,
    saldo,
    movimientos: movimientos.map((movimiento) => ({
      tipo: movimiento.tipo,
      monto: Number(movimiento.monto),
      concepto: movimiento.concepto,
      fecha: movimiento.fecha,
      created_at: movimiento.created_at,
    })),
  });
});
