import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import {
  guardarConfigTarjeta,
  useConfigTarjeta,
  type ConfigTarjeta,
} from '@/services/tarjeta';
import Tocable from '@/components/tocable';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';

const CAMPOS: { clave: keyof ConfigTarjeta; etiqueta: string; ejemplo: string; max: number }[] = [
  { clave: 'negocio', etiqueta: 'Nombre del negocio', ejemplo: 'Pulpería La Bendición', max: 40 },
  { clave: 'telefono', etiqueta: 'Teléfono', ejemplo: '9999-9999', max: 20 },
  { clave: 'direccion', etiqueta: 'Dirección', ejemplo: 'Col. Centro, frente al parque', max: 50 },
  { clave: 'mensaje', etiqueta: 'Mensaje', ejemplo: 'Escanea el código para ver tu saldo.', max: 70 },
];

/** Apartado de Ajustes: qué datos salen en las tarjetas con QR de los clientes. */
export default function AjustesTarjeta() {
  const guardada = useConfigTarjeta();
  // Borrador local: null = sin cambios (se muestra lo guardado).
  const [borrador, setBorrador] = useState<ConfigTarjeta | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState(false);
  const valores = borrador ?? guardada;

  const cambiar = (clave: keyof ConfigTarjeta, texto: string) => {
    setListo(false);
    setBorrador({ ...valores, [clave]: texto });
  };

  const guardar = async () => {
    if (!borrador || guardando) return;
    if (!borrador.negocio.trim()) {
      Alert.alert('Falta el nombre', 'Escribe el nombre de tu negocio para la tarjeta.');
      return;
    }
    setGuardando(true);
    try {
      await guardarConfigTarjeta(borrador);
      setBorrador(null);
      setListo(true);
      setTimeout(() => setListo(false), 2000);
    } catch {
      Alert.alert('Error', 'No se pudo guardar. Inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.titulo}>Tarjeta de clientes (QR)</Text>
      <Text style={styles.ayuda}>
        Estos datos salen en la tarjeta de cada cliente. La tarjeta se genera desde el botón QR
        en el detalle del cliente.
      </Text>

      {CAMPOS.map((c) => (
        <View key={c.clave} style={styles.campo}>
          <Text style={styles.etiqueta}>{c.etiqueta}</Text>
          <TextInput
            value={valores[c.clave]}
            onChangeText={(t) => cambiar(c.clave, t)}
            placeholder={c.ejemplo}
            maxLength={c.max}
            keyboardType={c.clave === 'telefono' ? 'phone-pad' : 'default'}
            style={styles.input}
          />
        </View>
      ))}

      <View style={styles.fila}>
        {listo && (
          <Animated.Text
            entering={FadeIn.reduceMotion(ReduceMotion.System)}
            exiting={FadeOut.reduceMotion(ReduceMotion.System)}
            style={styles.ok}
          >
            ✓ Guardado
          </Animated.Text>
        )}
        <Tocable
          style={[styles.boton, !borrador && styles.botonOff]}
          onPress={guardar}
          disabled={!borrador || guardando}
        >
          <Text style={styles.botonTexto}>{guardando ? 'Guardando…' : 'Guardar datos'}</Text>
        </Tocable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFF', borderRadius: 16, padding: 16, marginBottom: 12 },
  titulo: { fontSize: 15, fontWeight: '800', color: VERDE_OSCURO },
  ayuda: { fontSize: 12, color: '#6B7472', marginTop: 4, marginBottom: 6 },
  campo: { marginTop: 8 },
  etiqueta: { fontSize: 12, color: '#6B7472', fontWeight: '700', marginBottom: 4 },
  input: { backgroundColor: '#F4F6F5', borderRadius: 12, padding: 12, fontSize: 14 },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 14,
  },
  ok: { color: VERDE, fontWeight: '800' },
  boton: { backgroundColor: VERDE, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 18 },
  botonOff: { backgroundColor: '#B9C6C1' },
  botonTexto: { color: '#FFF', fontWeight: '800' },
});
