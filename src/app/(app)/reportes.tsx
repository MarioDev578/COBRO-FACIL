import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  diasDeAtraso,
  formatoLempiras,
  hayVencido,
  hoyISO,
  listarClientes,
  listarTodosMovimientos,
  saldoDe,
  type Cliente,
  type Movimiento,
} from '@/services/cobros';

const VERDE = '#137846';

export default function ReportesScreen() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    try {
      const [cs, ms] = await Promise.all([listarClientes(), listarTodosMovimientos()]);
      setClientes(cs);
      setMovs(ms);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo cargar');
    } finally {
      setCargando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  const datos = useMemo(() => {
    const porCliente = new Map<string, Movimiento[]>();
    for (const m of movs) {
      const k = String(m.cliente_id);
      if (!porCliente.has(k)) porCliente.set(k, []);
      porCliente.get(k)!.push(m);
    }
    const saldos = clientes.map((c) => ({
      ...c,
      saldo: saldoDe(porCliente.get(String(c.id)) ?? []),
    }));
    const total = saldos.filter((s) => s.saldo > 0).reduce((a, s) => a + s.saldo, 0);
    const mes = hoyISO().slice(0, 7);
    const cobradoMes = movs
      .filter((m) => m.tipo === 'abono' && m.fecha.startsWith(mes))
      .reduce((a, m) => a + m.monto, 0);
    const top5 = [...saldos].sort((a, b) => b.saldo - a.saldo).slice(0, 5);
    const vencidos = saldos
      .filter((s) => {
        if (s.saldo <= 0) return false;
        const ms = porCliente.get(String(s.id)) ?? [];
        return hayVencido(ms, s.dias_credito);
      })
      .map((s) => ({
        ...s,
        atraso: diasDeAtraso(porCliente.get(String(s.id)) ?? [], s.dias_credito),
      }))
      .sort((a, b) => b.atraso - a.atraso);
    return { total, cobradoMes, top5, max: top5[0]?.saldo ?? 1, vencidos };
  }, [clientes, movs]);

  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <ScrollView contentContainerStyle={styles.contenido}>
        <Text style={styles.titulo}>Reportes</Text>
        <Text style={styles.subtitulo}>Resumen de tu cartera</Text>

        {cargando ? (
          <ActivityIndicator style={{ marginTop: 32 }} />
        ) : (
          <>
            <View style={styles.fila}>
              <View style={styles.card}>
                <Text style={styles.cardMonto}>{formatoLempiras(datos.total)}</Text>
                <Text style={styles.cardEtiqueta}>Total por cobrar</Text>
              </View>
              <View style={styles.card}>
                <Text style={styles.cardMonto}>{formatoLempiras(datos.cobradoMes)}</Text>
                <Text style={styles.cardEtiqueta}>Cobrado este mes</Text>
              </View>
            </View>

            <Text style={styles.seccion}>Mayores saldos</Text>
            {datos.top5.map((c) => (
              <View key={String(c.id)} style={styles.barraFila}>
                <Text style={styles.barraNombre}>{c.nombre}</Text>
                <View style={styles.barraFondo}>
                  <View style={[styles.barra, { width: `${(c.saldo / datos.max) * 100}%` }]} />
                </View>
                <Text style={styles.barraMonto}>{formatoLempiras(c.saldo)}</Text>
              </View>
            ))}

            <Text style={styles.seccion}>Vencidos ({datos.vencidos.length})</Text>
            {datos.vencidos.map((c) => (
              <View key={String(c.id)} style={styles.filaVenc}>
                <View>
                  <Text style={styles.nombre}>{c.nombre}</Text>
                  <Text style={styles.atraso}>
                    Vencido hace {c.atraso} día{c.atraso === 1 ? '' : 's'}
                  </Text>
                </View>
                <Text style={styles.montoRojo}>{formatoLempiras(c.saldo)}</Text>
              </View>
            ))}
            {datos.vencidos.length === 0 && (
              <Text style={styles.ninguno}>Ningún vencido. Buen trabajo.</Text>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED' },
  contenido: { padding: 16, paddingBottom: 24 },
  titulo: { fontSize: 26, fontWeight: '800', color: '#111' },
  subtitulo: { fontSize: 13, color: '#6B7472', marginBottom: 12 },
  fila: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  card: { flex: 1, backgroundColor: '#FFF', borderRadius: 16, padding: 14 },
  cardMonto: { fontSize: 16, fontWeight: '800', color: '#111' },
  cardEtiqueta: { fontSize: 12, color: '#6B7472', marginTop: 4 },
  seccion: { fontSize: 16, fontWeight: '800', color: '#111', marginVertical: 10 },
  barraFila: { marginBottom: 10 },
  barraNombre: { fontSize: 13, fontWeight: '700', color: '#111', marginBottom: 4 },
  barraFondo: { backgroundColor: '#DDE3E1', borderRadius: 8, height: 10, overflow: 'hidden' },
  barra: { backgroundColor: VERDE, height: 10, borderRadius: 8 },
  barraMonto: { fontSize: 12, color: '#6B7472', marginTop: 2 },
  filaVenc: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  nombre: { fontSize: 15, fontWeight: '700', color: '#111' },
  atraso: { fontSize: 12, color: '#C0392B', marginTop: 2 },
  montoRojo: { fontSize: 15, fontWeight: '800', color: '#C0392B' },
  ninguno: { color: '#6B7472', marginTop: 4 },
});
