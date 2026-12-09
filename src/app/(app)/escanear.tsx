import type { ComponentType } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { requireOptionalNativeModule } from 'expo';

/**
 * La cámara es nativa: si la app instalada aún no la trae (build vieja),
 * se muestra un aviso en lugar de cerrar toda la app.
 */
const hayCamara = requireOptionalNativeModule('ExpoCamera') != null;

const Escaner: ComponentType | null = hayCamara
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/components/escaner') as { default: ComponentType }).default
  : null;

export default function EscanearScreen() {
  if (Escaner) return <Escaner />;
  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <View style={styles.card}>
        <Text style={styles.icono}>▦</Text>
        <Text style={styles.titulo}>Falta actualizar la app</Text>
        <Text style={styles.texto}>
          El escáner de tarjetas necesita la cámara, que viene en la nueva versión de la app.
          Instala la versión nueva para usarlo.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#FFF', borderRadius: 22, padding: 24, alignItems: 'center' },
  icono: { fontSize: 54, color: '#137846' },
  titulo: { fontSize: 20, fontWeight: '800', color: '#111', marginTop: 6 },
  texto: { fontSize: 14, color: '#6B7472', textAlign: 'center', marginTop: 8 },
});
