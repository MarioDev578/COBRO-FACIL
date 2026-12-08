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
import Constants from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import { useSession } from '@/ctx';
import {
  eliminarCliente,
  listarClientes,
  listarTodosMovimientos,
  type Cliente,
  type Movimiento,
} from '@/services/cobros';
import CopiaSeguridad from '@/components/copia-seguridad';

const VERDE = '#137846';
const ROJO = '#C0392B';

export default function AjustesScreen() {
  const { session, signOut } = useSession();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [borrandoId, setBorrandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [cs, ms] = await Promise.all([listarClientes(), listarTodosMovimientos()]);
      setClientes(cs);
      setMovs(ms);
    } catch {
      // Ajustes sigue usable (sesión) aunque fallen los datos.
    } finally {
      setCargando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  const resultados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return [];
    return clientes.filter((c) => c.nombre.toLowerCase().includes(q)).slice(0, 5);
  }, [busqueda, clientes]);

  const contarMovs = (id: string | number) =>
    movs.filter((m) => String(m.cliente_id) === String(id)).length;

  const pedirConfirmacion = (cliente: Cliente) => {
    const n = contarMovs(cliente.id);
    Alert.alert(
      'Eliminar cliente',
      `Se borrará "${cliente.nombre}" con sus ${n} movimiento${n === 1 ? '' : 's'}. No se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar todo',
          style: 'destructive',
          onPress: () => borrar(cliente),
        },
      ]
    );
  };

  const borrar = async (cliente: Cliente) => {
    setBorrandoId(String(cliente.id));
    try {
      await eliminarCliente(cliente.id);
      setBusqueda('');
      await cargar();
      Alert.alert('Listo', `"${cliente.nombre}" fue eliminado por completo.`);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo eliminar');
    } finally {
      setBorrandoId(null);
    }
  };

  const cerrarSesion = () => {
    Alert.alert('Cerrar sesión', '¿Seguro que quieres salir?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <Text style={styles.titulo}>Ajustes</Text>

        <View style={styles.card}>
          <Text style={styles.etiqueta}>Sesión</Text>
          <Text style={styles.email}>{session?.user.email ?? 'Sin correo'}</Text>
        </View>

        <View style={[styles.card, styles.cardPeligro]}>
          <Text style={styles.etiquetaRoja}>Eliminar cliente completo</Text>
          <Text style={styles.ayuda}>
            Busca al cliente y bórralo con todos sus movimientos. No se puede deshacer.
          </Text>
          <TextInput
            placeholder="⌕  Buscar cliente para eliminar..."
            value={busqueda}
            onChangeText={setBusqueda}
            style={styles.buscador}
          />
          {cargando ? (
            <ActivityIndicator />
          ) : (
            resultados.map((c) => (
              <View key={String(c.id)} style={styles.fila}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nombre}>{c.nombre}</Text>
                  <Text style={styles.detalle}>{contarMovs(c.id)} movimientos</Text>
                </View>
                <TouchableOpacity
                  style={styles.btnBorrar}
                  onPress={() => pedirConfirmacion(c)}
                  disabled={borrandoId === String(c.id)}
                >
                  <Text style={styles.btnBorrarTexto}>
                    {borrandoId === String(c.id) ? '...' : 'Eliminar'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        <CopiaSeguridad clientes={clientes} movs={movs} />

        <TouchableOpacity style={styles.boton} onPress={cerrarSesion}>
          <Text style={styles.botonTexto}>CERRAR SESIÓN</Text>
        </TouchableOpacity>

        <Text style={styles.version}>
          CobroFácil v{Constants.expoConfig?.version ?? '1.0.0'}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED' },
  contenido: { padding: 16, paddingBottom: 24 },
  titulo: { fontSize: 26, fontWeight: '800', color: '#111', marginBottom: 12 },
  card: { backgroundColor: '#FFF', borderRadius: 16, padding: 16, marginBottom: 12 },
  cardPeligro: { borderWidth: 1, borderColor: '#F0C4C0' },
  etiqueta: { fontSize: 12, color: '#6B7472', fontWeight: '700' },
  etiquetaRoja: { fontSize: 14, color: ROJO, fontWeight: '800' },
  email: { fontSize: 15, fontWeight: '700', color: '#111', marginTop: 4 },
  ayuda: { fontSize: 12, color: '#6B7472', marginTop: 4, marginBottom: 10 },
  buscador: {
    backgroundColor: '#F4F6F5',
    borderRadius: 14,
    padding: 13,
    fontSize: 14,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F2F1',
    marginTop: 6,
  },
  nombre: { fontSize: 15, fontWeight: '700', color: '#111' },
  detalle: { fontSize: 12, color: '#6B7472' },
  btnBorrar: {
    backgroundColor: '#FADBD8',
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 16,
  },
  btnBorrarTexto: { color: ROJO, fontWeight: '800', fontSize: 13 },
  boton: {
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
  },
  botonTexto: { color: '#FFF', fontWeight: '700' },
  version: { textAlign: 'center', color: '#9AA3A0', marginTop: 16, fontSize: 12 },
});
