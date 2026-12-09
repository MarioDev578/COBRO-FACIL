import { useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { dmaDeISO, hoyISO, isoDeDMA, type TipoMovimiento } from '@/services/cobros';
import { agregarMovimiento } from '@/services/datos';
import Tocable from '@/components/tocable';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';

type Props = {
  visible: boolean;
  clienteId: string | number | null;
  clienteNombre?: string;
  tipoInicial: TipoMovimiento;
  onClose: () => void;
  onGuardado: () => void;
};

export default function MovimientoModal({
  visible,
  clienteId,
  clienteNombre,
  tipoInicial,
  onClose,
  onGuardado,
}: Props) {
  const [tipo, setTipo] = useState<TipoMovimiento>(tipoInicial);
  const [fecha, setFecha] = useState(dmaDeISO(hoyISO()));
  const [descripcion, setDescripcion] = useState('');
  const [valor, setValor] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cerrar = () => {
    if (guardando) return;
    setTipo(tipoInicial);
    setFecha(dmaDeISO(hoyISO()));
    setDescripcion('');
    setValor('');
    onClose();
  };

  const monto = Number(valor.replace(',', '.'));
  const valido =
    clienteId !== null && isoDeDMA(fecha) !== null && Number.isFinite(monto) && monto > 0;

  const guardar = async () => {
    const iso = isoDeDMA(fecha);
    if (!valido || !iso || clienteId === null || guardando) return;
    setGuardando(true);
    try {
      // Se guarda en el teléfono al instante y se sube en segundo plano.
      await agregarMovimiento({
        cliente_id: clienteId,
        tipo,
        monto,
        concepto: descripcion,
        fecha: iso,
        fecha_vencimiento: null,
      });
      setGuardando(false);
      onGuardado();
      cerrar();
    } catch (e) {
      setGuardando(false);
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cerrar}>
      <View style={styles.fondo}>
        <View style={styles.tarjeta}>
          <Text style={styles.titulo}>
            {tipo === 'deuda' ? 'Agregar deuda' : 'Registrar abono'}
          </Text>
          {clienteNombre && <Text style={styles.cliente}>{clienteNombre}</Text>}

          <Text style={styles.etiqueta}>Día</Text>
          <TextInput value={fecha} onChangeText={setFecha} style={styles.input} />

          <Text style={styles.etiqueta}>Descripción</Text>
          <TextInput
            placeholder="Ej. Venta fiada"
            value={descripcion}
            onChangeText={setDescripcion}
            style={styles.input}
          />

          <Text style={styles.etiqueta}>Valor</Text>
          <TextInput
            placeholder="0.00"
            value={valor}
            onChangeText={setValor}
            keyboardType="decimal-pad"
            style={styles.input}
          />

          <View style={styles.filaTipo}>
            <Tocable style={styles.opcion} onPress={() => setTipo('deuda')}>
              <View style={[styles.radio, tipo === 'deuda' && styles.radioActivo]}>
                {tipo === 'deuda' && <View style={styles.radioPunto} />}
              </View>
              <Text style={styles.opcionTexto}>Me debe / Yo pagué</Text>
            </Tocable>
            <Tocable style={styles.opcion} onPress={() => setTipo('abono')}>
              <View style={[styles.radio, tipo === 'abono' && styles.radioActivo]}>
                {tipo === 'abono' && <View style={styles.radioPunto} />}
              </View>
              <Text style={styles.opcionTexto}>Yo debo / Me pagó</Text>
            </Tocable>
          </View>

          <View style={styles.filaBotones}>
            <Tocable onPress={cerrar}>
              <Text style={styles.cancelar}>CANCELAR</Text>
            </Tocable>
            <Tocable onPress={guardar} disabled={!valido || guardando}>
              <Text style={[styles.ok, (!valido || guardando) && styles.okOff]}>
                {guardando ? '...' : 'OK'}
              </Text>
            </Tocable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  tarjeta: { backgroundColor: '#FFF', borderRadius: 22, padding: 22 },
  titulo: { fontSize: 22, fontWeight: '800', color: '#111' },
  cliente: { fontSize: 13, color: VERDE, fontWeight: '700', marginTop: 2 },
  etiqueta: { fontSize: 14, fontWeight: '700', color: '#111', marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: '#F4F6F5',
    borderRadius: 14,
    padding: 14,
    fontSize: 15,
  },
  filaTipo: { flexDirection: 'row', gap: 16, marginTop: 16 },
  opcion: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#9AA3A0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActivo: { borderColor: VERDE },
  radioPunto: { width: 12, height: 12, borderRadius: 6, backgroundColor: VERDE },
  opcionTexto: { fontSize: 13, fontWeight: '600', color: '#111', flex: 1 },
  filaBotones: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 28,
    marginTop: 20,
  },
  cancelar: { color: VERDE, fontWeight: '800', fontSize: 15 },
  ok: { color: VERDE_OSCURO, fontWeight: '800', fontSize: 15 },
  okOff: { color: '#B9C6C1' },
});
