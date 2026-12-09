import type { Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Cliente } from '@/services/cobros';
import { textoQRCliente, URL_CONSULTA, type ConfigTarjeta } from '@/services/tarjeta';
import QRVista from '@/components/qr-vista';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';

/** Tamaño de diseño (9:16, como la pantalla de un teléfono). Se exporta a 1080 × 1920. */
export const ANCHO_DIGITAL = 360;
export const ALTO_DIGITAL = 640;

type Props = {
  cliente: Cliente;
  cfg: ConfigTarjeta;
  ref?: Ref<View>;
};

/**
 * Tarjeta vertical para mandar por WhatsApp como imagen:
 * el QR arriba y toda la información abajo.
 */
export default function TarjetaDigital({ cliente, cfg, ref }: Props) {
  const host = URL_CONSULTA.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return (
    <View ref={ref} collapsable={false} style={styles.raiz}>
      {/* Círculos decorativos del fondo */}
      <View style={[styles.circulo, styles.circulo1]} />
      <View style={[styles.circulo, styles.circulo2]} />

      <View style={styles.cabecera}>
        <Text style={styles.sobretitulo}>TARJETA DE CLIENTE</Text>
        <Text style={styles.negocio} numberOfLines={2}>
          {cfg.negocio || 'Mi negocio'}
        </Text>
      </View>

      <View style={styles.qrCaja}>
        <QRVista texto={textoQRCliente(cliente)} tamano={160} color={VERDE_OSCURO} />
      </View>
      <Text style={styles.qrLeyenda}>Escanea el código para ver tu saldo</Text>

      <View style={styles.panel}>
        <Text style={styles.etiqueta}>CLIENTE</Text>
        <Text style={styles.cliente} numberOfLines={2}>
          {cliente.nombre}
        </Text>

        {!!cliente.pin_usuario && (
          <View style={styles.codigoCaja}>
            <Text style={styles.codigoEt}>Tu código personal</Text>
            <Text style={styles.codigo}>{cliente.pin_usuario.split('').join(' ')}</Text>
          </View>
        )}

        <View style={styles.divisor} />

        {!!cfg.telefono && (
          <View style={styles.dato}>
            <Text style={styles.datoIcono}>☎</Text>
            <Text style={styles.datoTexto} numberOfLines={1}>
              {cfg.telefono}
            </Text>
          </View>
        )}
        {!!cfg.direccion && (
          <View style={styles.dato}>
            <Text style={styles.datoIcono}>⌂</Text>
            <Text style={styles.datoTexto} numberOfLines={2}>
              {cfg.direccion}
            </Text>
          </View>
        )}
        {!!cfg.mensaje && (
          <Text style={styles.mensaje} numberOfLines={2}>
            {cfg.mensaje}
          </Text>
        )}

        <View style={styles.pie}>
          <Text style={styles.pieTexto}>Consulta tu saldo en</Text>
          <Text style={styles.pieUrl} numberOfLines={1}>
            {host}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: {
    width: ANCHO_DIGITAL,
    height: ALTO_DIGITAL,
    backgroundColor: VERDE_OSCURO,
    overflow: 'hidden',
    alignItems: 'center',
  },
  circulo: { position: 'absolute', borderRadius: 999, backgroundColor: VERDE },
  circulo1: { width: 260, height: 260, top: -90, right: -80, opacity: 0.55 },
  circulo2: { width: 180, height: 180, top: 150, left: -90, opacity: 0.4 },
  cabecera: { alignItems: 'center', paddingTop: 26, paddingHorizontal: 24 },
  sobretitulo: { color: '#BFE5CF', fontSize: 10, fontWeight: '800', letterSpacing: 2.5 },
  negocio: {
    color: '#FFF',
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 4,
  },
  qrCaja: {
    marginTop: 16,
    backgroundColor: '#FFF',
    borderRadius: 22,
    padding: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  qrLeyenda: { color: '#D6EFE0', fontSize: 11, fontWeight: '600', marginTop: 8 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: 330,
    backgroundColor: '#FFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 16,
  },
  etiqueta: { fontSize: 10, color: '#6B7472', fontWeight: '800', letterSpacing: 1.5 },
  cliente: { fontSize: 24, fontWeight: '900', color: '#111', marginTop: 2 },
  codigoCaja: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#E6F4EC',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginTop: 10,
  },
  codigoEt: { fontSize: 12, color: VERDE_OSCURO, fontWeight: '700' },
  codigo: { fontSize: 22, color: VERDE_OSCURO, fontWeight: '900', letterSpacing: 2 },
  divisor: { height: 1, backgroundColor: '#E5E8E7', marginVertical: 12 },
  dato: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  datoIcono: { width: 22, fontSize: 14, color: VERDE },
  datoTexto: { flex: 1, fontSize: 13, color: '#333', fontWeight: '600' },
  mensaje: { fontSize: 12, color: '#6B7472', fontStyle: 'italic', marginTop: 4 },
  pie: {
    marginTop: 'auto',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#EEF1F0',
    paddingTop: 8,
  },
  pieTexto: { fontSize: 9, color: '#9AA3A0' },
  pieUrl: { fontSize: 10, color: VERDE, fontWeight: '700' },
});
