import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import {
  diasDeAtraso,
  etiquetaVence,
  formatoLempiras,
  listarClientes,
  listarTodosMovimientos,
  proximoVence,
  saldoDe,
  type Cliente,
  type Movimiento,
} from '@/services/cobros';
import ClienteModal from '@/components/cliente-modal';

const VERDE = '#137846';
type Filtro = 'todos' | 'vencidos' | 'mayor';

type Fila = Cliente & { saldo: number; vencido: boolean; atraso: number; detalle: string };

export default function ClientesScreen() {
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(false);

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

  const lista: Fila[] = useMemo(() => {
    const porCliente = new Map<string, Movimiento[]>();
    for (const m of movs) {
      const k = String(m.cliente_id);
      if (!porCliente.has(k)) porCliente.set(k, []);
      porCliente.get(k)!.push(m);
    }
    let base: Fila[] = clientes.map((c) => {
      const mc = porCliente.get(String(c.id)) ?? [];
      const activos = mc.filter((m) => m.cuenta_actual !== false);
      const saldo = saldoDe(mc);
      const atraso = diasDeAtraso(mc, c.dias_credito);
      const vencido = atraso > 0;
      const proximo = proximoVence(mc, c.dias_credito);
      const detalle = vencido
        ? `Vencido hace ${atraso} día${atraso === 1 ? '' : 's'}`
        : proximo
          ? etiquetaVence(proximo)
          : activos.length > 0
            ? `${activos.length} movimiento${activos.length > 1 ? 's' : ''}`
            : mc.length > 0
              ? 'Cuenta a cero'
              : 'Sin movimientos';
      return { ...c, saldo, vencido, atraso, detalle };
    });
    if (filtro === 'vencidos') {
      base = base.filter((c) => c.vencido);
      base.sort((a, b) => b.atraso - a.atraso);
    } else {
      base.sort((a, b) => b.saldo - a.saldo);
    }
    const q = busqueda.trim().toLowerCase();
    if (q) base = base.filter((c) => c.nombre.toLowerCase().includes(q));
    return base;
  }, [clientes, movs, busqueda, filtro]);

  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <View style={styles.contenido}>
        <View style={styles.encabezado}>
          <View>
            <Text style={styles.titulo}>Clientes</Text>
            <Text style={styles.subtitulo}>
              {clientes.length} persona{clientes.length === 1 ? '' : 's'} registrada{clientes.length === 1 ? '' : 's'}
            </Text>
          </View>
          <TouchableOpacity style={styles.btnMas} onPress={() => setModal(true)}>
            <Text style={styles.btnMasTexto}>＋</Text>
          </TouchableOpacity>
        </View>

        <TextInput
          placeholder="⌕  Buscar cliente..."
          value={busqueda}
          onChangeText={setBusqueda}
          style={styles.buscador}
        />

        <View style={styles.filaChips}>
          <TouchableOpacity
            style={[styles.chip, filtro === 'todos' && styles.chipActivoVerde]}
            onPress={() => setFiltro('todos')}
          >
            <Text style={[styles.chipTexto, filtro === 'todos' && styles.chipTextoActivo]}>
              Todos
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, filtro === 'vencidos' && styles.chipActivoRojo]}
            onPress={() => setFiltro('vencidos')}
          >
            <Text style={[styles.chipTextoRojo, filtro === 'vencidos' && styles.chipTextoActivo]}>
              Vencidos
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, filtro === 'mayor' && styles.chipActivoVerde]}
            onPress={() => setFiltro('mayor')}
          >
            <Text style={[styles.chipTexto, filtro === 'mayor' && styles.chipTextoActivo]}>
              Mayor saldo
            </Text>
          </TouchableOpacity>
        </View>

        {cargando ? (
          <ActivityIndicator style={{ marginTop: 32 }} />
        ) : (
          <ScrollView>
            {lista.map((c) => (
              <TouchableOpacity
                key={String(c.id)}
                style={styles.fila}
                onPress={() =>
                  router.push({ pathname: '/clientes/[id]', params: { id: String(c.id) } })
                }
              >
                <View>
                  <Text style={styles.nombre}>{c.nombre}</Text>
                  <Text style={styles.detalle}>{c.detalle}</Text>
                </View>
                <Text style={styles.saldo}>{formatoLempiras(c.saldo)}</Text>
              </TouchableOpacity>
            ))}
            {lista.length === 0 && (
              <View style={styles.vacioBox}>
                <Text style={styles.vacio}>
                  {clientes.length === 0
                    ? 'Aún no tienes clientes. Toca ＋ para agregar el primero.'
                    : 'Sin resultados para esa búsqueda.'}
                </Text>
                {clientes.length === 0 && (
                  <TouchableOpacity style={styles.btnPrimero} onPress={() => setModal(true)}>
                    <Text style={styles.btnPrimeroTexto}>Agregar cliente</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </ScrollView>
        )}
      </View>

      <ClienteModal
        visible={modal}
        onClose={() => setModal(false)}
        onGuardado={() => {
          setModal(false);
          cargar();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED' },
  contenido: { flex: 1, padding: 16 },
  encabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  titulo: { fontSize: 26, fontWeight: '800', color: '#111' },
  subtitulo: { fontSize: 13, color: '#6B7472', marginTop: 2 },
  btnMas: {
    backgroundColor: VERDE,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnMasTexto: { color: '#FFF', fontSize: 24, fontWeight: '700' },
  buscador: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 13,
    fontSize: 14,
    marginBottom: 10,
  },
  filaChips: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  chip: {
    backgroundColor: '#FFF',
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  chipActivoVerde: { backgroundColor: '#D9EFE2' },
  chipActivoRojo: { backgroundColor: '#FADBD8' },
  chipTexto: { fontSize: 13, fontWeight: '700', color: VERDE },
  chipTextoRojo: { fontSize: 13, fontWeight: '700', color: '#C0392B' },
  chipTextoActivo: { color: '#111' },
  fila: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nombre: { fontSize: 16, fontWeight: '800', color: '#111' },
  detalle: { fontSize: 12, color: '#6B7472', marginTop: 2 },
  saldo: { fontSize: 15, fontWeight: '800', color: VERDE },
  vacioBox: { alignItems: 'center', marginTop: 32 },
  vacio: { textAlign: 'center', color: '#6B7472' },
  btnPrimero: {
    backgroundColor: VERDE,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 24,
    marginTop: 14,
  },
  btnPrimeroTexto: { color: '#FFF', fontWeight: '700' },
});
