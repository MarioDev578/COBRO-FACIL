import { StyleSheet, Text, View } from 'react-native';
import { refrescarDatos, useDatos } from '@/services/datos';
import Tocable from '@/components/tocable';

/** Aviso pequeño: sin conexión / movimientos pendientes / sincronizando. */
export default function EstadoSincronizacion() {
  const { sinConexion, pendientes, sincronizando } = useDatos();
  const n = pendientes.length;
  const conError = pendientes.some((p) => p.error);

  if (!sinConexion && n === 0) return null;

  const movTxt = `${n} movimiento${n === 1 ? '' : 's'}`;
  let texto: string;
  if (sinConexion) {
    texto = n > 0
      ? `Sin conexión • ${movTxt} se subirán al volver internet`
      : 'Sin conexión • mostrando datos guardados';
  } else if (sincronizando) {
    texto = `Sincronizando ${movTxt}...`;
  } else if (conError) {
    texto = `${movTxt} sin subir • toca para reintentar`;
  } else {
    texto = `${movTxt} por sincronizar • toca para reintentar`;
  }

  return (
    <Tocable
      style={[styles.caja, sinConexion ? styles.cajaOffline : styles.cajaPendiente]}
      onPress={() => refrescarDatos().catch(() => undefined)}
      disabled={sincronizando}
      accessibilityRole="button"
      accessibilityLabel={texto}
    >
      <View style={[styles.punto, sinConexion ? styles.puntoOffline : styles.puntoPendiente]} />
      <Text style={styles.texto}>{texto}</Text>
    </Tocable>
  );
}

const styles = StyleSheet.create({
  caja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  cajaOffline: { backgroundColor: '#FDEBD0' },
  cajaPendiente: { backgroundColor: '#D9EFE2' },
  punto: { width: 8, height: 8, borderRadius: 4 },
  puntoOffline: { backgroundColor: '#D68910' },
  puntoPendiente: { backgroundColor: '#137846' },
  texto: { flex: 1, fontSize: 12, fontWeight: '700', color: '#333' },
});
