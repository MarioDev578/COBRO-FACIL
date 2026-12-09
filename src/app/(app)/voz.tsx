import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { formatoLempiras, hoyISO, type Cliente } from '@/services/cobros';
import {
  agregarMovimiento,
  obtenerEstadoDatos,
  refrescarSiHaceFalta,
  useDatos,
} from '@/services/datos';
import { interpretarOrden, type OrdenVoz } from '@/services/voz';
import EstadoSincronizacion from '@/components/estado-sincronizacion';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';
const ROJO = '#C0392B';

type Fase = 'reposo' | 'grabando' | 'procesando';

export default function VozScreen() {
  const { clientes } = useDatos();
  const [fase, setFase] = useState<Fase>('reposo');
  const [texto, setTexto] = useState('');
  const [segundos, setSegundos] = useState(0);
  const [cancelarArmado, setCancelarArmado] = useState(false);
  const [modal, setModal] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState('Mantén presionado el micrófono para hablar');

  const faseRef = useRef<Fase>('reposo');
  const textoRef = useRef('');
  const inicioX = useRef(0);
  const clientesRef = useRef<Cliente[]>([]);
  const modalRef = useRef(false);
  const esperaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    faseRef.current = fase;
  }, [fase]);

  useEffect(() => {
    clientesRef.current = clientes;
  }, [clientes]);

  const limpiarEspera = () => {
    if (esperaRef.current) {
      clearTimeout(esperaRef.current);
      esperaRef.current = null;
    }
  };

  // Al soltar: valida lo escuchado. Solo abre confirmación si está completo.
  const resolverAlSoltar = () => {
    limpiarEspera();
    setFase('reposo');
    setCancelarArmado(false);
    const o = interpretarOrden(textoRef.current, clientesRef.current);
    const elegible =
      o.tipo !== null && o.monto !== null && (o.cliente !== null || o.candidatas.length > 0);
    if (elegible) {
      modalRef.current = true;
      setModal(true);
    } else if (!textoRef.current.trim()) {
      setAviso('No te entendí. Mantén presionado y repítelo.');
    } else {
      const faltan = [
        o.tipo === null ? 'el tipo (fiado/abono)' : '',
        o.monto === null ? 'la cantidad' : '',
        o.cliente === null && o.candidatas.length === 0 ? 'el cliente' : '',
      ]
        .filter(Boolean)
        .join(', ');
      setAviso(`Escuché "${textoRef.current.trim()}" pero falta ${faltan}. Repítelo.`);
    }
  };

  useFocusEffect(
    useCallback(() => {
      refrescarSiHaceFalta();
    }, [])
  );

  const orden: OrdenVoz = useMemo(
    () => interpretarOrden(texto, clientes),
    [texto, clientes]
  );

  useSpeechRecognitionEvent('result', (event) => {
    const t = event.results[0]?.transcript ?? '';
    if (t) {
      textoRef.current = t;
      setTexto(t);
    }
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (event.error === 'aborted') return;
    if (event.error === 'not-allowed') {
      limpiarEspera();
      setFase('reposo');
      setCancelarArmado(false);
      setAviso('Sin permiso de micrófono. Actívalo en Ajustes del teléfono.');
      return;
    }
    if (faseRef.current !== 'reposo' && !modalRef.current) {
      resolverAlSoltar();
    }
  });

  useSpeechRecognitionEvent('end', () => {
    if (faseRef.current !== 'reposo' && !modalRef.current) {
      resolverAlSoltar();
    }
  });

  useEffect(() => {
    if (fase !== 'grabando') return;
    const t = setInterval(() => {
      setSegundos((s) => s + 1);
    }, 500);
    return () => clearInterval(t);
  }, [fase]);

  useEffect(() => {
    return () => {
      limpiarEspera();
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // limpieza al salir
      }
    };
  }, []);

  const iniciar = async () => {
    limpiarEspera();
    modalRef.current = false;
    setAviso('Escuchando...');
    setSegundos(0);
    setTexto('');
    textoRef.current = '';
    setCancelarArmado(false);
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        setAviso('Sin permiso de micrófono. Actívalo en Ajustes del teléfono.');
        return;
      }
      setFase('grabando');
      ExpoSpeechRecognitionModule.start({
        lang: 'es-ES',
        interimResults: true,
        continuous: false,
      });
    } catch {
      setFase('reposo');
      setAviso('No se pudo iniciar. Revisa el micrófono e inténtalo de nuevo.');
    }
  };

  const finalizar = (cancelar: boolean) => {
    if (faseRef.current !== 'grabando') return;
    if (cancelar) {
      limpiarEspera();
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // sin reconocedor activo
      }
      setFase('reposo');
      setTexto('');
      textoRef.current = '';
      setCancelarArmado(false);
      setAviso('Orden cancelada. Mantén presionado para otra.');
      return;
    }
    setFase('procesando');
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // sigue al plan B de abajo
    }
    // Plan B: si el reconocedor ya había terminado solo (sin 'end'),
    // resolvemos con lo escuchado en vez de quedarnos colgados.
    limpiarEspera();
    esperaRef.current = setTimeout(() => {
      if (!modalRef.current && faseRef.current !== 'reposo') {
        resolverAlSoltar();
      }
    }, 2500);
  };

  const onToqueInicia = (x: number) => {
    inicioX.current = x;
    iniciar();
  };

  const onToqueMueve = (x: number) => {
    setCancelarArmado(x - inicioX.current > 90);
  };

  const onToqueTermina = (cancelar: boolean) => {
    finalizar(cancelar);
  };

  const cerrarModal = () => {
    if (guardando) return;
    modalRef.current = false;
    setModal(false);
    setClienteElegido(null);
    setTexto('');
    textoRef.current = '';
    setAviso('Mantén presionado el micrófono para hablar');
  };

  const [clienteElegido, setClienteElegido] = useState<string | null>(null);
  const clienteFinal = clienteElegido
    ? (clientes.find((c) => String(c.id) === clienteElegido) ?? orden.cliente)
    : orden.cliente;
  const completa = orden.tipo !== null && orden.monto !== null && clienteFinal !== null;

  const guardar = async () => {
    if (!completa || !orden.tipo || orden.monto === null || !clienteFinal || guardando) return;
    setGuardando(true);
    try {
      await agregarMovimiento({
        cliente_id: clienteFinal.id,
        tipo: orden.tipo,
        monto: orden.monto,
        concepto: `Voz: ${orden.texto}`,
        fecha: hoyISO(),
        fecha_vencimiento: null,
      });
      const sinRed = obtenerEstadoDatos().sinConexion;
      Alert.alert(
        'Listo',
        `${orden.tipo === 'deuda' ? 'Deuda' : 'Abono'} de ${formatoLempiras(orden.monto)} para ${clienteFinal.nombre}.` +
          (sinRed ? '\nSin conexión: se subirá cuando vuelva internet.' : '')
      );
      cerrarModal();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const mm = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;

  return (
    <SafeAreaView style={styles.fondo} edges={['top']}>
      <View style={styles.contenido}>
        <EstadoSincronizacion />
        <View style={styles.estado}>
          <View
            style={[
              styles.punto,
              fase === 'grabando' ? styles.puntoVerde : styles.puntoGris,
            ]}
          />
          <Text style={styles.estadoTexto}>
            {fase === 'grabando' ? `Grabando ${mm}` : fase === 'procesando' ? 'Entendiendo...' : 'Voz'}
          </Text>
        </View>

        <View style={styles.tarjeta}>
          <Text style={styles.etiqueta}>ESTÁS DICIENDO</Text>
          <Text style={styles.transcripto}>{texto || '—'}</Text>
        </View>

        <View style={styles.tarjeta}>
          <Text style={styles.datosTitulo}>Datos detectados</Text>
          <View style={styles.filaDato}>
            <Text style={styles.datoEt}>Tipo</Text>
            <Text style={styles.datoValor}>
              {orden.tipo === 'deuda' ? '✓ Fiado' : orden.tipo === 'abono' ? '✓ Abono' : '···'}
            </Text>
          </View>
          <View style={styles.filaDato}>
            <Text style={styles.datoEt}>Cantidad</Text>
            <Text style={styles.datoValor}>
              {orden.monto !== null ? `✓ ${formatoLempiras(orden.monto)}` : '···'}
            </Text>
          </View>
          <View style={styles.filaDato}>
            <Text style={styles.datoEt}>Cliente</Text>
            <Text style={styles.datoValor}>
              {orden.cliente ? `✓ ${orden.cliente.nombre}` : '···'}
            </Text>
          </View>
        </View>

        <Text style={styles.aviso}>{aviso}</Text>

        <View style={styles.zonaMic}>
          {cancelarArmado && (
            <Text style={styles.cancelarTexto}>Suelta para cancelar</Text>
          )}
          <View
            onStartShouldSetResponder={() => true}
            onTouchStart={(e) => onToqueInicia(e.nativeEvent.pageX)}
            onTouchMove={(e) => onToqueMueve(e.nativeEvent.pageX)}
            onTouchEnd={() => onToqueTermina(cancelarArmado)}
            onTouchCancel={() => onToqueTermina(true)}
          >
            <View style={[styles.mic, cancelarArmado ? styles.micRojo : styles.micVerde]}>
              <Text style={styles.micIcono}>🎙</Text>
            </View>
          </View>
          <Text style={styles.hint}>Mantén presionado • desliza → para cancelar</Text>
        </View>
      </View>

      <Modal visible={modal} transparent animationType="fade" onRequestClose={cerrarModal}>
        <View style={styles.fondoModal}>
          <View style={styles.tarjetaModal}>
            <Text style={styles.tituloModal}>Confirmar orden</Text>
            <Text style={styles.ordenTexto}>“{orden.texto}”</Text>

            <View style={styles.filaDato}>
              <Text style={styles.datoEt}>Tipo</Text>
              <Text style={styles.datoValor}>
                {orden.tipo === 'deuda' ? 'Fiado' : orden.tipo === 'abono' ? 'Abono' : '—'}
              </Text>
            </View>
            <View style={styles.filaDato}>
              <Text style={styles.datoEt}>Cantidad</Text>
              <Text style={styles.datoValor}>
                {orden.monto !== null ? formatoLempiras(orden.monto) : '—'}
              </Text>
            </View>
            <View style={styles.filaDato}>
              <Text style={styles.datoEt}>Cliente</Text>
              <Text style={styles.datoValor}>{clienteFinal?.nombre ?? '—'}</Text>
            </View>

            {orden.candidatas.length > 1 && (
              <View style={styles.candidatas}>
                {orden.candidatas.map((c) => (
                  <TouchableOpacity
                    key={String(c.id)}
                    style={[
                      styles.chip,
                      clienteFinal && String(clienteFinal.id) === String(c.id) && styles.chipActivo,
                    ]}
                    onPress={() => setClienteElegido(String(c.id))}
                  >
                    <Text
                      style={[
                        styles.chipTexto,
                        clienteFinal &&
                          String(clienteFinal.id) === String(c.id) &&
                          styles.chipTextoActivo,
                      ]}
                    >
                      {c.nombre}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {!completa && (
              <Text style={styles.incompleta}>
                Falta {orden.tipo === null ? 'el tipo (fiado/abono) ' : ''}
                {orden.monto === null ? 'la cantidad ' : ''}
                {clienteFinal === null ? 'el cliente' : ''}. Cancela y repítelo.
              </Text>
            )}

            <View style={styles.filaBotones}>
              <TouchableOpacity style={styles.btnCancelar} onPress={cerrarModal}>
                <Text style={styles.btnCancelarTexto}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnOk, (!completa || guardando) && styles.btnOff]}
                onPress={guardar}
                disabled={!completa || guardando}
              >
                <Text style={styles.btnOkTexto}>{guardando ? '...' : 'OK'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#EDEEED' },
  contenido: { flex: 1, padding: 16 },
  estado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  punto: { width: 10, height: 10, borderRadius: 5 },
  puntoVerde: { backgroundColor: VERDE },
  puntoGris: { backgroundColor: '#9AA3A0' },
  estadoTexto: { fontSize: 14, fontWeight: '700', color: '#111' },
  tarjeta: { backgroundColor: '#FFF', borderRadius: 18, padding: 16, marginBottom: 10, marginTop: 12 },
  etiqueta: { fontSize: 11, color: '#6B7472', fontWeight: '700', letterSpacing: 1 },
  transcripto: { fontSize: 19, fontWeight: '800', color: '#111', marginTop: 4 },
  datosTitulo: { fontSize: 15, fontWeight: '800', color: '#111', marginBottom: 6 },
  filaDato: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  datoEt: { fontSize: 14, color: '#6B7472' },
  datoValor: { fontSize: 14, fontWeight: '800', color: '#111' },
  aviso: { textAlign: 'center', color: '#6B7472', fontSize: 13, marginTop: 2 },
  zonaMic: { marginTop: 'auto', alignItems: 'center', paddingBottom: 10 },
  cancelarTexto: { color: ROJO, fontWeight: '800', marginBottom: 8 },
  mic: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micVerde: { backgroundColor: VERDE },
  micRojo: { backgroundColor: ROJO },
  micIcono: { fontSize: 36 },
  hint: { color: '#9AA3A0', fontSize: 12, marginTop: 8 },
  fondoModal: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  tarjetaModal: { backgroundColor: '#FFF', borderRadius: 22, padding: 22 },
  tituloModal: { fontSize: 20, fontWeight: '800', color: '#111' },
  ordenTexto: { fontSize: 14, color: VERDE_OSCURO, fontStyle: 'italic', marginVertical: 8 },
  candidatas: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: {
    backgroundColor: '#F0F2F1',
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  chipActivo: { backgroundColor: VERDE },
  chipTexto: { fontSize: 13, fontWeight: '700', color: '#111' },
  chipTextoActivo: { color: '#FFF' },
  incompleta: { fontSize: 12, color: ROJO, marginTop: 10 },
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
  btnOk: {
    flex: 1,
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  btnOff: { backgroundColor: '#B9C6C1' },
  btnOkTexto: { fontWeight: '800', color: '#FFF', fontSize: 16 },
});
