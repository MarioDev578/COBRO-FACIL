import { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { formatoLempiras, saldoDe, type Cliente, type Movimiento } from '@/services/cobros';
import { descargarRespaldoExcel, descargarRespaldoPDF } from '@/services/exportar';

const VERDE = '#137846';

type Props = {
  clientes: Cliente[];
  movs: Movimiento[];
};

type Formato = 'excel' | 'pdf';

export default function CopiaSeguridad({ clientes, movs }: Props) {
  const [descargando, setDescargando] = useState<Formato | null>(null);

  const { filas, total } = useMemo(() => {
    const porCliente = new Map<string, Movimiento[]>();
    for (const m of movs) {
      const k = String(m.cliente_id);
      if (!porCliente.has(k)) porCliente.set(k, []);
      porCliente.get(k)!.push(m);
    }
    const filas = clientes.map((cliente) => {
      const mc = porCliente.get(String(cliente.id)) ?? [];
      return { cliente, movs: mc, saldo: saldoDe(mc) };
    });
    const total = filas.reduce((a, f) => a + (f.saldo > 0 ? f.saldo : 0), 0);
    return { filas, total };
  }, [clientes, movs]);

  const descargar = async (formato: Formato) => {
    if (descargando) return;
    setDescargando(formato);
    try {
      let archivo: string;
      if (formato === 'excel') {
        archivo = await descargarRespaldoExcel(filas, total);
      } else {
        const d = new Date();
        const hoy = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        archivo = await descargarRespaldoPDF(filas, total, hoy);
      }
      Alert.alert('Respaldo guardado', `${archivo}\n${filas.length} clientes • ${formatoLempiras(total)}`);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo descargar');
    } finally {
      setDescargando(null);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.etiqueta}>Copia de seguridad</Text>
      <Text style={styles.ayuda}>
        Descarga en Excel la lista de clientes con nombre completo, teléfono y deuda. Se guarda
        automáticamente.
      </Text>
      <Text style={styles.resumen}>
        {filas.length} clientes • {formatoLempiras(total)}
      </Text>
      <TouchableOpacity
        style={[styles.btn, descargando !== null && styles.btnOff]}
        onPress={() => descargar('excel')}
        disabled={descargando !== null}
      >
        <Text style={styles.btnTexto}>
          {descargando === 'excel' ? 'Descargando...' : 'Descargar Excel'}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.btnSecundario}
        onPress={() => descargar('pdf')}
        disabled={descargando !== null}
      >
        <Text style={[styles.btnSecundarioTexto, descargando !== null && styles.textoOff]}>
          {descargando === 'pdf' ? 'Descargando...' : 'Descargar PDF con movimientos'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFF', borderRadius: 16, padding: 16, marginBottom: 12 },
  etiqueta: { fontSize: 14, color: '#111', fontWeight: '800' },
  ayuda: { fontSize: 12, color: '#6B7472', marginTop: 4 },
  resumen: { fontSize: 13, fontWeight: '700', color: VERDE, marginTop: 8, marginBottom: 10 },
  btn: {
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  btnOff: { backgroundColor: '#B9C6C1' },
  btnTexto: { color: '#FFF', fontWeight: '700' },
  btnSecundario: { padding: 12, alignItems: 'center', marginTop: 4 },
  btnSecundarioTexto: { color: VERDE, fontWeight: '700' },
  textoOff: { color: '#B9C6C1' },
});
