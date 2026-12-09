import { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion, ZoomIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import type { Cliente } from '@/services/cobros';
import {
  compartirTarjeta,
  imprimirTarjeta,
  textoQRCliente,
  useConfigTarjeta,
} from '@/services/tarjeta';
import { guardarArchivoEnCarpeta } from '@/services/exportar';
import QRVista from '@/components/qr-vista';
import TarjetaDigital, { ALTO_DIGITAL, ANCHO_DIGITAL } from '@/components/tarjeta-digital';
import Tocable from '@/components/tocable';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';
const WHATSAPP = '#25D366';

/** Escala de la vista previa de la tarjeta digital dentro de la ventana. */
const ESCALA_PREVIA = 0.56;

type Vista = 'impresa' | 'digital';
type Accion = 'compartir' | 'imprimir' | 'whatsapp' | 'png';

type Props = {
  visible: boolean;
  cliente: Cliente;
  onClose: () => void;
};

function nombreArchivo(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `tarjeta-${limpio || 'cliente'}`;
}

/** Vista previa de la tarjeta con QR del cliente: impresa (PDF) o digital (PNG). */
export default function TarjetaClienteModal({ visible, cliente, onClose }: Props) {
  const cfg = useConfigTarjeta();
  const [vista, setVista] = useState<Vista>('impresa');
  const [ocupado, setOcupado] = useState<Accion | null>(null);
  const refDigital = useRef<View>(null);

  /** Convierte la tarjeta digital en una imagen PNG de 1080 × 1920. */
  const capturarPNG = () =>
    captureRef(refDigital, {
      format: 'png',
      result: 'tmpfile',
      width: ANCHO_DIGITAL * 3,
      height: ALTO_DIGITAL * 3,
      fileName: nombreArchivo(cliente.nombre),
    });

  const accion = async (tipo: Accion) => {
    if (ocupado) return;
    setOcupado(tipo);
    try {
      if (tipo === 'compartir') {
        await compartirTarjeta(cliente, cfg);
      } else if (tipo === 'imprimir') {
        await imprimirTarjeta(cliente, cfg);
      } else if (tipo === 'whatsapp') {
        const uri = await capturarPNG();
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error('Compartir no está disponible en este teléfono');
        }
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: `Enviar tarjeta a ${cliente.nombre}`,
          UTI: 'public.png',
        });
      } else {
        const uri = await capturarPNG();
        const base64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const archivo = await guardarArchivoEnCarpeta(
          nombreArchivo(cliente.nombre),
          base64,
          'image/png',
          'png'
        );
        Alert.alert('Imagen guardada', `Se guardó "${archivo}" en tu carpeta de respaldos.`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      // Cerrar el diálogo de impresión o de compartir no es un error.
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
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={styles.titulo}>Tarjeta con QR</Text>
            <Text style={styles.sub}>
              {vista === 'impresa'
                ? 'Para imprimir y recortar. Escanéala desde la pestaña QR para anotar fiados o abonos.'
                : 'Imagen para el celular del cliente. Envíasela por WhatsApp.'}
            </Text>

            <View style={styles.selector}>
              {(['impresa', 'digital'] as const).map((v) => (
                <Tocable
                  key={v}
                  style={[styles.opcion, vista === v && styles.opcionActiva]}
                  onPress={() => setVista(v)}
                >
                  <Text style={[styles.opcionTexto, vista === v && styles.opcionTextoActivo]}>
                    {v === 'impresa' ? '🖨 Impresa (PDF)' : '📱 Digital (PNG)'}
                  </Text>
                </Tocable>
              ))}
            </View>

            {vista === 'impresa' ? (
              <Animated.View
                key="impresa"
                entering={ZoomIn.duration(240).reduceMotion(ReduceMotion.System)}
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
            ) : (
              <Animated.View
                key="digital"
                entering={ZoomIn.duration(240).reduceMotion(ReduceMotion.System)}
                style={styles.previaMarco}
              >
                <View style={styles.previaEscala}>
                  <TarjetaDigital cliente={cliente} cfg={cfg} />
                </View>
              </Animated.View>
            )}

            {!cliente.pin_usuario && (
              <Animated.Text entering={FadeIn.delay(150)} style={styles.aviso}>
                Este cliente no tiene código de 4 dígitos: el QR funciona en la app, pero para ver
                su saldo en la web edita al cliente y ponle un código.
              </Animated.Text>
            )}

            {vista === 'impresa' ? (
              <>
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
              </>
            ) : (
              <>
                <Tocable
                  style={[styles.btnPrincipal, { backgroundColor: WHATSAPP }]}
                  onPress={() => accion('whatsapp')}
                >
                  <Text style={styles.btnPrincipalTexto}>
                    {ocupado === 'whatsapp' ? 'Preparando imagen…' : 'Enviar por WhatsApp'}
                  </Text>
                </Tocable>
                {!!cliente.telefono && (
                  <Text style={styles.pista}>
                    En WhatsApp elige el chat de {cliente.nombre} ({cliente.telefono}).
                  </Text>
                )}
                <View style={styles.fila}>
                  <Tocable style={styles.btnSec} onPress={() => accion('png')}>
                    <Text style={styles.btnSecTexto}>
                      {ocupado === 'png' ? 'Guardando…' : '⬇ Guardar PNG'}
                    </Text>
                  </Tocable>
                  <Tocable style={styles.btnSec} onPress={irAjustes}>
                    <Text style={styles.btnSecTexto}>✎ Editar datos</Text>
                  </Tocable>
                </View>
              </>
            )}
            <Tocable style={styles.btnCerrar} onPress={onClose}>
              <Text style={styles.btnCerrarTexto}>Cerrar</Text>
            </Tocable>
          </ScrollView>

          {/* Copia a tamaño real, fuera de la pantalla: es la que se convierte en imagen. */}
          {vista === 'digital' && (
            <View style={styles.fueraDePantalla} pointerEvents="none">
              <TarjetaDigital ref={refDigital} cliente={cliente} cfg={cfg} />
            </View>
          )}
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
  hoja: { backgroundColor: '#FFF', borderRadius: 22, padding: 18, maxHeight: '94%' },
  titulo: { fontSize: 20, fontWeight: '800', color: '#111' },
  sub: { fontSize: 13, color: '#6B7472', marginTop: 4, marginBottom: 12 },
  selector: {
    flexDirection: 'row',
    backgroundColor: '#F0F2F1',
    borderRadius: 14,
    padding: 4,
    marginBottom: 14,
  },
  opcion: { flex: 1, borderRadius: 11, paddingVertical: 9, alignItems: 'center' },
  opcionActiva: {
    backgroundColor: '#FFF',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  opcionTexto: { fontSize: 13, fontWeight: '700', color: '#6B7472' },
  opcionTextoActivo: { color: VERDE_OSCURO },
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
  previaMarco: {
    alignSelf: 'center',
    width: ANCHO_DIGITAL * ESCALA_PREVIA,
    height: ALTO_DIGITAL * ESCALA_PREVIA,
    borderRadius: 18,
    overflow: 'hidden',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    backgroundColor: VERDE_OSCURO,
  },
  previaEscala: {
    width: ANCHO_DIGITAL,
    height: ALTO_DIGITAL,
    transformOrigin: 'top left',
    transform: [{ scale: ESCALA_PREVIA }],
  },
  fueraDePantalla: { position: 'absolute', left: -5000, top: 0 },
  aviso: { fontSize: 12, color: '#9A6B00', marginTop: 10 },
  pista: { fontSize: 12, color: '#6B7472', textAlign: 'center', marginTop: 6 },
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
