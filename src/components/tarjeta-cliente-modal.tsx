import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion, ZoomIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import type { Cliente } from '@/services/cobros';
import {
  compartirTarjeta,
  imprimirTarjeta,
  textoQRCliente,
  useConfigTarjeta,
} from '@/services/tarjeta';
import QRVista from '@/components/qr-vista';
import Tocable from '@/components/tocable';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';

type Props = {
  visible: boolean;
  cliente: Cliente;
  onClose: () => void;
};

/** Vista previa de la tarjeta con QR del cliente, para compartir o imprimir. */
export default function TarjetaClienteModal({ visible, cliente, onClose }: Props) {
  const cfg = useConfigTarjeta();
  const [ocupado, setOcupado] = useState<'compartir' | 'imprimir' | null>(null);

  const accion = async (tipo: 'compartir' | 'imprimir') => {
    if (ocupado) return;
    setOcupado(tipo);
    try {
      if (tipo === 'compartir') await compartirTarjeta(cliente, cfg);
      else await imprimirTarjeta(cliente, cfg);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      // Cerrar el diálogo de impresión no es un error.
      if (!/cancel/i.test(msg)) Alert.alert('No se pudo', msg || 'Inténtalo de nuevo');
    } finally {
      setOcupado(null);
    }
  };

  const irAjustes = () => {
    onClose();
    router.navigate('/ajustes');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.fondo} onPress={onClose}>
        <Pressable style={styles.hoja} onPress={() => undefined}>
          <Text style={styles.titulo}>Tarjeta con QR</Text>
          <Text style={styles.sub}>
            Escanéala desde la pestaña QR para anotar fiados o abonos al instante.
          </Text>

          <Animated.View
            entering={ZoomIn.duration(260).reduceMotion(ReduceMotion.System)}
            style={styles.tarjeta}
          >
            <View style={styles.franja} />
            <View style={styles.izq}>
              <Text style={styles.negocio} numberOfLines={2}>
                {cfg.negocio || 'Mi negocio'}
              </Text>
              {!!cfg.telefono && <Text style={styles.extra}>☎ {cfg.telefono}</Text>}
              {!!cfg.direccion && (
                <Text style={styles.extra} numberOfLines={1}>
                  {cfg.direccion}
                </Text>
              )}
              <View style={styles.sep} />
              <Text style={styles.et}>CLIENTE</Text>
              <Text style={styles.cliente} numberOfLines={2}>
                {cliente.nombre}
              </Text>
              {!!cliente.pin_usuario && (
                <Text style={styles.codigo}>
                  Código: <Text style={{ fontWeight: '800' }}>{cliente.pin_usuario}</Text>
                </Text>
              )}
              {!!cfg.mensaje && (
                <Text style={styles.mensaje} numberOfLines={2}>
                  {cfg.mensaje}
                </Text>
              )}
            </View>
            <QRVista texto={textoQRCliente(cliente)} tamano={104} />
          </Animated.View>

          {!cliente.pin_usuario && (
            <Animated.Text entering={FadeIn.delay(150)} style={styles.aviso}>
              Este cliente no tiene código de 4 dígitos: el QR funciona en la app, pero para ver
              su saldo en la web edita al cliente y ponle un código.
            </Animated.Text>
          )}

          <Tocable style={styles.btnPrincipal} onPress={() => accion('compartir')}>
            <Text style={styles.btnPrincipalTexto}>
              {ocupado === 'compartir' ? 'Preparando…' : 'Compartir PDF (WhatsApp, guardar…)'}
            </Text>
          </Tocable>
          <View style={styles.fila}>
            <Tocable style={styles.btnSec} onPress={() => accion('imprimir')}>
              <Text style={styles.btnSecTexto}>
                {ocupado === 'imprimir' ? 'Abriendo…' : '🖨 Imprimir'}
              </Text>
            </Tocable>
            <Tocable style={styles.btnSec} onPress={irAjustes}>
              <Text style={styles.btnSecTexto}>✎ Editar datos</Text>
            </Tocable>
          </View>
          <Tocable style={styles.btnCerrar} onPress={onClose}>
            <Text style={styles.btnCerrarTexto}>Cerrar</Text>
          </Tocable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  hoja: { backgroundColor: '#FFF', borderRadius: 22, padding: 18 },
  titulo: { fontSize: 20, fontWeight: '800', color: '#111' },
  sub: { fontSize: 13, color: '#6B7472', marginTop: 4, marginBottom: 14 },
  tarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDE3E1',
    paddingVertical: 12,
    paddingRight: 8,
    paddingLeft: 16,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  franja: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 6,
    backgroundColor: VERDE,
  },
  izq: { flex: 1, paddingRight: 6 },
  negocio: { fontSize: 16, fontWeight: '800', color: VERDE_OSCURO },
  extra: { fontSize: 11, color: '#444', marginTop: 1 },
  sep: { height: 1, backgroundColor: '#E5E8E7', marginVertical: 8 },
  et: { fontSize: 9, color: '#6B7472', fontWeight: '700', letterSpacing: 1 },
  cliente: { fontSize: 15, fontWeight: '800', color: '#111' },
  codigo: { fontSize: 12, color: '#333', marginTop: 2 },
  mensaje: { fontSize: 10, color: '#6B7472', marginTop: 6 },
  aviso: { fontSize: 12, color: '#9A6B00', marginTop: 10 },
  btnPrincipal: {
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
    marginTop: 16,
  },
  btnPrincipalTexto: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  fila: { flexDirection: 'row', gap: 10, marginTop: 10 },
  btnSec: {
    flex: 1,
    backgroundColor: '#EAF4EE',
    borderRadius: 14,
    padding: 13,
    alignItems: 'center',
  },
  btnSecTexto: { color: VERDE_OSCURO, fontWeight: '800' },
  btnCerrar: { padding: 12, alignItems: 'center', marginTop: 4 },
  btnCerrarTexto: { color: '#6B7472', fontWeight: '700' },
});
