import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  diasDeAtraso,
  formatearFecha,
  formatoLempiras,
  igualarCuentaACero,
  listarMovimientos,
  obtenerCliente,
  saldoDe,
  type Cliente,
  type Movimiento,
  type TipoMovimiento,
} from '@/services/cobros';
import MovimientoModal from '@/components/movimiento-modal';
import ClienteModal from '@/components/cliente-modal';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';
const ROJO = '#C0392B';

const PASO = 8;

export default function DetalleClienteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(false);
  const [modalEditar, setModalEditar] = useState(false);
  const [igualandoCero, setIgualandoCero] = useState(false);
  const [tipoModal, setTipoModal] = useState<TipoMovimiento>('deuda');
  const [visibles, setVisibles] = useState(PASO);

  const cargar = useCallback(async () => {
    try {
      const [c, movimientos] = await Promise.all([
        obtenerCliente(id),
        listarMovimientos(id),
      ]);
      setCliente(c);
      setMovs(c ? movimientos : []);
      setVisibles(PASO);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo cargar');
    } finally {
      setCargando(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  const abrirModal = (tipo: TipoMovimiento) => {
    setTipoModal(tipo);
    setModal(true);
  };

  const confirmarIgualarCero = () => {
    if (!cliente || igualandoCero || saldoDe(movs) === 0) return;
    Alert.alert(
      '¿Igualar cuenta a cero?',
      'El saldo actual quedará en cero sin registrar un abono. El historial se conservará y los días de crédito volverán a contar desde el primer movimiento posterior.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Igualar a cero',
          style: 'destructive',
          onPress: () => {
            setIgualandoCero(true);
            void igualarCuentaACero(cliente.id)
              .then(cargar)
              .catch((e: unknown) => {
                Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo igualar a cero');
              })
              .finally(() => setIgualandoCero(false));
          },
        },
      ]
    );
  };

  if (cargando) {
    return (
      <SafeAreaView style={styles.fondo}>
        <ActivityIndicator style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  if (!cliente) {
    return (
      <SafeAreaView style={styles.fondo}>
        <Text style={styles.vacio}>Cliente no encontrado.</Text>
      </SafeAreaView>
    );
  }

  const saldo = saldoDe(movs);
  const atraso = diasDeAtraso(movs, cliente.dias_credito);
  const hayMovimientosActuales = movs.some((m) => m.cuenta_actual !== false);
  const alDia = atraso === 0;

  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <ScrollView contentContainerStyle={styles.contenido}>
        <View style={styles.encabezado}>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.atras}>‹</Text>
          </TouchableOpacity>
          <View style={styles.encabezadoTexto}>
            <Text style={styles.nombre}>{cliente.nombre}</Text>
            {!!cliente.telefono && <Text style={styles.telefono}>{cliente.telefono}</Text>}
            {cliente.dias_credito !== null && cliente.dias_credito > 0 && (
              <Text style={styles.telefono}>Crédito: {cliente.dias_credito} días</Text>
            )}
          </View>
          <TouchableOpacity
            style={styles.btnEditar}
            onPress={() => setModalEditar(true)}
            accessibilityRole="button"
            accessibilityLabel="Ver y editar información del cliente"
          >
            <Text style={styles.btnEditarTexto}>⚙</Text>
          </TouchableOpacity>
          {atraso > 0 ? (
            <View style={styles.badgeRojo}>
              <Text style={styles.badgeRojoTexto}>
                Vencido {atraso}d
              </Text>
            </View>
          ) : alDia && hayMovimientosActuales ? (
            <View style={styles.badge}>
              <Text style={styles.badgeTexto}>Al día</Text>
            </View>
          ) : (
            <View />
          )}
        </View>

        <View style={styles.tarjetaSaldo}>
          <Text style={styles.etiqueta}>SALDO PENDIENTE</Text>
          <Text style={styles.saldo}>{formatoLempiras(saldo)}</Text>
        </View>

        <View style={styles.filaBotones}>
          <TouchableOpacity style={styles.btnDeuda} onPress={() => abrirModal('deuda')}>
            <Text style={styles.btnTextoBlanco}>+ Agregar deuda</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btnAbono} onPress={() => abrirModal('abono')}>
            <Text style={styles.btnTextoBlanco}>Registrar abono</Text>
          </TouchableOpacity>
          {saldo !== 0 && (
            <TouchableOpacity
              style={[styles.btnCero, igualandoCero && styles.btnCeroDeshabilitado]}
              onPress={confirmarIgualarCero}
              disabled={igualandoCero}
              accessibilityRole="button"
              accessibilityLabel="Igualar la cuenta a cero"
            >
              <Text style={styles.btnCeroTexto}>
                {igualandoCero ? '...' : 'A cero'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.seccion}>
          Movimientos ({movs.length > visibles ? `${visibles} de ${movs.length}` : movs.length})
        </Text>
        {!hayMovimientosActuales && movs.length > 0 && (
          <Text style={styles.notaAjuste}>
            Cuenta a cero. Los días de crédito empiezan con el próximo movimiento.
          </Text>
        )}

        {movs.length > PASO && (
          <TouchableOpacity
            style={styles.btnAnteriores}
            onPress={() =>
              setVisibles((v) => (v >= movs.length ? PASO : v + PASO))
            }
          >
            <Text style={styles.btnAnterioresTexto}>
              {visibles >= movs.length
                ? 'Mostrar menos'
                : `Ver anteriores (${movs.length - visibles} más)`}
            </Text>
          </TouchableOpacity>
        )}

        {movs.slice(0, visibles).map((m) => (
          <View key={String(m.id)} style={styles.filaMov}>
            <View style={{ flex: 1 }}>
              <Text style={styles.concepto}>{m.concepto || (m.tipo === 'deuda' ? 'Deuda' : 'Abono')}</Text>
              <Text style={styles.fecha}>{formatearFecha(m.fecha)}</Text>
              {m.cuenta_actual === false && (
                <Text style={styles.fecha}>Historial anterior al ajuste a cero</Text>
              )}
            </View>
            <Text style={[styles.monto, m.tipo === 'deuda' ? styles.rojo : styles.verdeOscuro]}>
              {m.tipo === 'deuda' ? '+' : '−'} {formatoLempiras(m.monto)}
            </Text>
          </View>
        ))}
        {movs.length === 0 && (
          <Text style={styles.vacio}>Sin movimientos. Agrega la primera deuda.</Text>
        )}
      </ScrollView>

      <MovimientoModal
        visible={modal}
        clienteId={cliente.id}
        clienteNombre={cliente.nombre}
        tipoInicial={tipoModal}
        onClose={() => setModal(false)}
        onGuardado={() => {
          setModal(false);
          cargar();
        }}
      />
      {modalEditar && (
        <ClienteModal
          visible
          cliente={cliente}
          onClose={() => setModalEditar(false)}
          onGuardado={() => {
            setModalEditar(false);
            cargar();
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED' },
  contenido: { padding: 16, paddingBottom: 24 },
  encabezado: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  atras: { fontSize: 30, fontWeight: '700', color: '#111', paddingRight: 10 },
  encabezadoTexto: { flex: 1 },
  nombre: { fontSize: 22, fontWeight: '800', color: '#111' },
  telefono: { fontSize: 13, color: '#6B7472' },
  btnEditar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF',
    marginHorizontal: 8,
  },
  btnEditarTexto: { fontSize: 21, color: VERDE_OSCURO },
  badge: { backgroundColor: '#D9EFE2', borderRadius: 14, paddingVertical: 5, paddingHorizontal: 12 },
  badgeTexto: { color: VERDE, fontSize: 12, fontWeight: '700' },
  badgeRojo: { backgroundColor: '#FADBD8', borderRadius: 14, paddingVertical: 5, paddingHorizontal: 12 },
  badgeRojoTexto: { color: ROJO, fontSize: 12, fontWeight: '700' },
  tarjetaSaldo: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
  },
  etiqueta: { fontSize: 12, color: '#6B7472', fontWeight: '700', letterSpacing: 1 },
  saldo: { fontSize: 32, fontWeight: '800', color: VERDE_OSCURO, marginTop: 4 },
  filaBotones: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  btnDeuda: {
    flex: 1,
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
  },
  btnAbono: {
    flex: 1,
    backgroundColor: VERDE_OSCURO,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
  },
  btnCero: {
    backgroundColor: '#D9EFE2',
    borderRadius: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCeroDeshabilitado: { opacity: 0.6 },
  btnCeroTexto: { color: VERDE_OSCURO, fontWeight: '800', fontSize: 13 },
  btnTextoBlanco: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  seccion: { fontSize: 17, fontWeight: '800', color: '#111', marginBottom: 10 },
  notaAjuste: { fontSize: 13, color: '#6B7472', marginBottom: 10 },
  filaMov: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  concepto: { fontSize: 15, fontWeight: '700', color: '#111' },
  fecha: { fontSize: 12, color: '#6B7472', marginTop: 2 },
  monto: { fontSize: 15, fontWeight: '800' },
  rojo: { color: ROJO },
  verdeOscuro: { color: VERDE_OSCURO },
  vacio: { textAlign: 'center', marginTop: 40, color: '#6B7472' },
  btnAnteriores: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#DDE3E1',
  },
  btnAnterioresTexto: { color: VERDE, fontWeight: '700', fontSize: 14 },
});
