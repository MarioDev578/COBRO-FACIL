import { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { actualizarCliente, crearCliente, esErrorDeRed, type Cliente } from '@/services/cobros';
import { refrescarDatos } from '@/services/datos';
import Tocable from '@/components/tocable';

const VERDE = '#137846';

type Props = {
  visible: boolean;
  onClose: () => void;
  onGuardado: () => void;
  cliente?: Cliente;
};

export default function ClienteModal({ visible, onClose, onGuardado, cliente }: Props) {
  const editando = cliente !== undefined;
  const [nombre, setNombre] = useState(cliente?.nombre ?? '');
  const [pin, setPin] = useState(cliente?.pin_usuario ?? '');
  const [contacto, setContacto] = useState(cliente?.telefono ?? '');
  const [direccion, setDireccion] = useState(cliente?.direccion ?? '');
  const [dias, setDias] = useState(
    cliente?.dias_credito !== null && cliente?.dias_credito !== undefined
      ? String(cliente.dias_credito)
      : ''
  );
  const [guardando, setGuardando] = useState(false);

  const valido = nombre.trim().length > 0 && /^\d{4}$/.test(pin);
  const diasNum = dias.trim() === '' ? null : Number(dias);

  const limpiar = () => {
    setNombre(cliente?.nombre ?? '');
    setPin(cliente?.pin_usuario ?? '');
    setContacto(cliente?.telefono ?? '');
    setDireccion(cliente?.direccion ?? '');
    setDias(
      cliente?.dias_credito !== null && cliente?.dias_credito !== undefined
        ? String(cliente.dias_credito)
        : ''
    );
  };

  const cerrar = () => {
    if (guardando) return;
    limpiar();
    onClose();
  };

  const guardar = async () => {
    if (!valido || guardando) return;
    if (diasNum !== null && (!Number.isInteger(diasNum) || diasNum < 0)) {
      Alert.alert('Revisa los días', 'Los días de crédito deben ser un número entero (ej. 15).');
      return;
    }
    setGuardando(true);
    try {
      const datos = {
        nombre,
        contacto,
        direccion,
        dias_credito: diasNum,
        pin_usuario: pin,
      };
      if (cliente) {
        await actualizarCliente(cliente.id, datos);
      } else {
        await crearCliente(datos);
      }
      await refrescarDatos().catch(() => undefined);
      limpiar();
      onGuardado();
    } catch (e) {
      Alert.alert(
        'Error',
        esErrorDeRed(e)
          ? 'Sin conexión. Los clientes solo se pueden crear o editar con internet; los movimientos sí se pueden registrar sin conexión.'
          : e instanceof Error
            ? e.message
            : `No se pudo ${editando ? 'actualizar' : 'crear'} el cliente`
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cerrar}>
      <View style={styles.fondo}>
        <View style={styles.tarjeta}>
          <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={styles.titulo}>{editando ? 'Información del cliente' : 'Agregar cliente'}</Text>
          <Text style={styles.subtitulo}>
            {editando ? 'Consulta o modifica sus datos.' : 'Ingresa los datos básicos del cliente.'}
          </Text>

          <View style={styles.filaEtiqueta}>
            <Text style={styles.etiqueta}>Nombre</Text>
            <Text style={styles.obligatorio}>Obligatorio</Text>
          </View>
          <TextInput
            placeholder="Nombre completo"
            value={nombre}
            onChangeText={setNombre}
            style={styles.input}
          />

          <View style={styles.filaEtiqueta}>
            <Text style={styles.etiqueta}>Código para el cliente</Text>
            <Text style={styles.obligatorio}>4 dígitos</Text>
          </View>
          <TextInput
            placeholder="Ej. 0427"
            value={pin}
            onChangeText={(valor) => setPin(valor.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            maxLength={4}
            style={styles.input}
            accessibilityLabel="Código PIN de cuatro dígitos del cliente"
          />
          <Text style={styles.ayuda}>
            El cliente usará este código para consultar su saldo y movimientos. Cada cliente debe tener uno distinto.
          </Text>

          <View style={styles.filaEtiqueta}>
            <Text style={styles.etiqueta}>Contacto</Text>
            <Text style={styles.opcional}>Opcional</Text>
          </View>
          <TextInput
            placeholder="Teléfono o correo electrónico"
            value={contacto}
            onChangeText={setContacto}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <View style={styles.filaEtiqueta}>
            <Text style={styles.etiqueta}>Dirección</Text>
            <Text style={styles.opcional}>Opcional</Text>
          </View>
          <TextInput
            placeholder="Calle, número y referencia"
            value={direccion}
            onChangeText={setDireccion}
            style={styles.input}
          />

          <View style={styles.filaEtiqueta}>
            <Text style={styles.etiqueta}>Días de crédito</Text>
            <Text style={styles.opcional}>Opcional</Text>
          </View>
          <TextInput
            placeholder="Ej. 15"
            value={dias}
            onChangeText={setDias}
            keyboardType="number-pad"
            style={styles.input}
          />

          {!valido && (
            <Text style={styles.ayuda}>Completa el nombre para poder continuar.</Text>
          )}

          <View style={styles.filaBotones}>
            <Tocable style={styles.btnCancelar} onPress={cerrar}>
              <Text style={styles.btnCancelarTexto}>Cancelar</Text>
            </Tocable>
            <Tocable
              style={[styles.btnGuardar, (!valido || guardando) && styles.btnOff]}
              onPress={guardar}
              disabled={!valido || guardando}
            >
              <Text style={styles.btnGuardarTexto}>
                {guardando ? 'Guardando...' : editando ? 'Guardar cambios' : 'Agregar cliente'}
              </Text>
            </Tocable>
          </View>
          </ScrollView>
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
  subtitulo: { fontSize: 13, color: '#6B7472', marginTop: 2, marginBottom: 12 },
  filaEtiqueta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 6,
  },
  etiqueta: { fontSize: 14, fontWeight: '700', color: '#111' },
  obligatorio: { fontSize: 12, color: VERDE, fontWeight: '600' },
  opcional: { fontSize: 12, color: '#9AA3A0' },
  input: {
    backgroundColor: '#F4F6F5',
    borderRadius: 14,
    padding: 14,
    fontSize: 14,
  },
  ayuda: { fontSize: 12, color: '#6B7472', marginTop: 10 },
  filaBotones: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btnCancelar: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDE3E1',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  btnCancelarTexto: { fontWeight: '700', color: '#111' },
  btnGuardar: {
    flex: 1,
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  btnOff: { backgroundColor: '#B9C6C1' },
  btnGuardarTexto: { fontWeight: '700', color: '#FFF' },
});
