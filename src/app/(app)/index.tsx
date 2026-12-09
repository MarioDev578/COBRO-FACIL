import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import {
  diasDeAtraso,
  formatoLempiras,
  hayVencido,
  hoyISO,
  proximoVence,
  saldoDe,
  sumarDiasISO,
  type Movimiento,
} from '@/services/cobros';
import { refrescarDatos, refrescarSiHaceFalta, useDatos } from '@/services/datos';
import EstadoSincronizacion from '@/components/estado-sincronizacion';
import Animated from 'react-native-reanimated';
import Tocable from '@/components/tocable';
import { entradaFila, reacomodo } from '@/services/animaciones';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';

export default function InicioScreen() {
  const { clientes, movs, listo } = useDatos();
  const cargando = !listo;
  const [refrescando, setRefrescando] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refrescarSiHaceFalta();
    }, [])
  );

  const deslizar = useCallback(() => {
    setRefrescando(true);
    refrescarDatos({ completo: true })
      .catch((e: unknown) =>
        Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo actualizar')
      )
      .finally(() => setRefrescando(false));
  }, []);

  const resumen = useMemo(() => {
    const porCliente = new Map<string, Movimiento[]>();
    for (const m of movs) {
      const k = String(m.cliente_id);
      if (!porCliente.has(k)) porCliente.set(k, []);
      porCliente.get(k)!.push(m);
    }
    const saldos = clientes.map((c) => {
      const mc = porCliente.get(String(c.id)) ?? [];
      return {
        ...c,
        saldo: saldoDe(mc),
        vencido: hayVencido(mc, c.dias_credito),
        atraso: diasDeAtraso(mc, c.dias_credito),
      };
    });
    const conSaldo = saldos.filter((s) => s.saldo > 0);
    const total = conSaldo.reduce((a, s) => a + s.saldo, 0);
    const vencidos = saldos.filter((s) => s.saldo > 0 && s.vencido).length;
    const mes = hoyISO().slice(0, 7);
    const cobradoMes = movs
      .filter((m) => m.tipo === 'abono' && m.fecha.startsWith(mes))
      .reduce((a, m) => a + m.monto, 0);
    const limite = sumarDiasISO(hoyISO(), 7);
    const vencePronto = saldos
      .filter((s) => {
        const ms = porCliente.get(String(s.id)) ?? [];
        const prox = proximoVence(ms, s.dias_credito);
        return s.saldo > 0 && prox !== null && prox <= limite;
      })
      .reduce((a, s) => a + s.saldo, 0);
    const top3 = [...saldos].sort((a, b) => b.saldo - a.saldo).slice(0, 3);
    return { total, conSaldo: conSaldo.length, vencidos, cobradoMes, vencePronto, top3 };
  }, [clientes, movs]);

  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={deslizar} />}
      >
        <View style={styles.filaSaludo}>
          <View>
            <Text style={styles.saludo}>Buenos días</Text>
            <Text style={styles.titulo}>Cuentas por cobrar</Text>
          </View>
          <View style={styles.avatar} />
        </View>

        <EstadoSincronizacion />

        {cargando ? (
          <ActivityIndicator style={{ marginTop: 32 }} />
        ) : clientes.length === 0 ? (
          <View style={styles.vacioBox}>
            <Text style={styles.vacioTitulo}>Empieza tu cartera</Text>
            <Text style={styles.vacio}>
              Agrega tu primer cliente y registra su deuda para verla aquí.
            </Text>
            <Tocable
              style={styles.btnPrimero}
              onPress={() => router.push('/clientes')}
            >
              <Text style={styles.btnPrimeroTexto}>Ir a Clientes</Text>
            </Tocable>
          </View>
        ) : (
          <>
            <Animated.View entering={entradaFila(0)} style={styles.tarjetaTotal}>
              <Text style={styles.etiquetaTotal}>TOTAL POR COBRAR</Text>
              <Text style={styles.montoTotal}>{formatoLempiras(resumen.total)}</Text>
              <Text style={styles.subTotal}>
                {resumen.conSaldo} clientes con saldo • {resumen.vencidos} vencidos
              </Text>
            </Animated.View>

            <Animated.View entering={entradaFila(1)} style={styles.filaMini}>
              <View style={styles.miniCard}>
                <Text style={styles.miniMonto}>{formatoLempiras(resumen.cobradoMes)}</Text>
                <Text style={styles.miniEtiqueta}>Cobrado este mes</Text>
              </View>
              <View style={styles.miniCard}>
                <Text style={styles.miniMonto}>{formatoLempiras(resumen.vencePronto)}</Text>
                <Text style={styles.miniEtiqueta}>Vence pronto</Text>
              </View>
            </Animated.View>

            <View style={styles.filaSeccion}>
              <Text style={styles.seccion}>Clientes con mayor saldo</Text>
              <Tocable onPress={() => router.push('/clientes')}>
                <Text style={styles.verTodos}>Ver todos</Text>
              </Tocable>
            </View>

            {resumen.top3.map((c, i) => (
              <Tocable
                key={String(c.id)}
                entering={entradaFila(i + 2)}
                layout={reacomodo}
                style={styles.filaCliente}
                onPress={() =>
                  router.push({ pathname: '/clientes/[id]', params: { id: String(c.id) } })
                }
              >
                <View>
                  <Text style={styles.nombre}>{c.nombre}</Text>
                  <Text style={styles.detalle}>
                    {c.vencido
                      ? `Vencido hace ${c.atraso} día${c.atraso === 1 ? '' : 's'}`
                      : 'Con saldo pendiente'}
                  </Text>
                </View>
                <Text style={styles.saldo}>{formatoLempiras(c.saldo)}</Text>
              </Tocable>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED' },
  contenido: { padding: 16, paddingBottom: 24 },
  filaSaludo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  saludo: { fontSize: 13, color: '#6B7472' },
  titulo: { fontSize: 24, fontWeight: '800', color: '#111' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: VERDE },
  tarjetaTotal: {
    backgroundColor: '#2E8B57',
    borderRadius: 20,
    padding: 20,
    marginBottom: 12,
  },
  etiquetaTotal: { color: '#D9EFE2', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  montoTotal: { color: '#FFF', fontSize: 34, fontWeight: '800', marginVertical: 6 },
  subTotal: { color: '#E7F4EC', fontSize: 13 },
  filaMini: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  miniCard: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
  },
  miniMonto: { fontSize: 17, fontWeight: '800', color: '#111' },
  miniEtiqueta: { fontSize: 12, color: '#6B7472', marginTop: 4 },
  filaSeccion: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  seccion: { fontSize: 16, fontWeight: '800', color: '#111' },
  verTodos: { fontSize: 13, color: VERDE, fontWeight: '600' },
  filaCliente: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nombre: { fontSize: 15, fontWeight: '700', color: '#111' },
  detalle: { fontSize: 12, color: '#6B7472', marginTop: 2 },
  saldo: { fontSize: 15, fontWeight: '800', color: VERDE_OSCURO },
  vacioBox: { alignItems: 'center', marginTop: 48, paddingHorizontal: 24 },
  vacioTitulo: { fontSize: 20, fontWeight: '800', color: '#111' },
  vacio: { textAlign: 'center', color: '#6B7472', marginTop: 8 },
  btnPrimero: {
    backgroundColor: VERDE,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 32,
    marginTop: 18,
  },
  btnPrimeroTexto: { color: '#FFF', fontWeight: '700' },
});
