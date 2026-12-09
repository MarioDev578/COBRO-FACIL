import { useCallback, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  ReduceMotion,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated';
import {
  formatoLempiras,
  hoyISO,
  saldoDe,
  type Cliente,
  type TipoMovimiento,
} from '@/services/cobros';
import {
  agregarMovimiento,
  obtenerEstadoDatos,
  refrescarSiHaceFalta,
  useDatos,
} from '@/services/datos';
import { clienteDeQR } from '@/services/tarjeta';
import Tocable from '@/components/tocable';

const VERDE = '#137846';
const VERDE_OSCURO = '#0C5B37';
const ROJO = '#C0392B';

type Fase = 'escaneando' | 'tipo' | 'monto' | 'listo';

const RAPIDOS = [20, 50, 100, 500];
const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];

const animar = <T extends { reduceMotion: (r: ReduceMotion) => T }>(a: T) =>
  a.reduceMotion(ReduceMotion.System);

/** Añade una tecla al monto escrito (máx. 2 decimales y 8 cifras). */
function teclear(actual: string, tecla: string): string {
  if (tecla === '⌫') return actual.slice(0, -1);
  if (tecla === '.') {
    if (actual.includes('.')) return actual;
    return actual === '' ? '0.' : `${actual}.`;
  }
  const [entero, dec] = actual.split('.');
  if (dec !== undefined && dec.length >= 2) return actual;
  if (dec === undefined && entero.length >= 8) return actual;
  if (actual === '0') return tecla;
  return actual + tecla;
}

export default function Escaner() {
  const enfocada = useIsFocused();
  const { clientes, movs } = useDatos();
  const [permiso, pedirPermiso] = useCameraPermissions();

  const [fase, setFase] = useState<Fase>('escaneando');
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [tipo, setTipo] = useState<TipoMovimiento>('deuda');
  const [monto, setMonto] = useState('');
  const [concepto, setConcepto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [linterna, setLinterna] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ sinRed: boolean; saldoNuevo: number } | null>(
    null
  );

  // Evita leer el mismo QR varias veces seguidas mientras sigue frente a la cámara.
  const bloqueado = useRef(false);
  const ultimoInvalido = useRef<{ data: string; hasta: number } | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useFocusEffect(
    useCallback(() => {
      refrescarSiHaceFalta();
    }, [])
  );

  const saldoActual = useMemo(() => {
    if (!cliente) return 0;
    return saldoDe(movs.filter((m) => String(m.cliente_id) === String(cliente.id)));
  }, [cliente, movs]);

  const valor = Number(monto) || 0;
  const saldoNuevo = tipo === 'deuda' ? saldoActual + valor : saldoActual - valor;

  const reiniciar = () => {
    if (temporizador.current) clearTimeout(temporizador.current);
    setFase('escaneando');
    setCliente(null);
    setMonto('');
    setConcepto('');
    setResultado(null);
    setAviso(null);
    // Pequeña pausa para no releer al instante la tarjeta que sigue enfrente.
    temporizador.current = setTimeout(() => {
      bloqueado.current = false;
    }, 900);
  };

  const alEscanear = ({ data }: BarcodeScanningResult) => {
    if (bloqueado.current) return;
    const ahora = Date.now();
    const inv = ultimoInvalido.current;
    if (inv && inv.data === data && inv.hasta > ahora) return;

    const encontrado = clienteDeQR(data, clientes);
    if (!encontrado) {
      ultimoInvalido.current = { data, hasta: ahora + 3000 };
      setAviso('Este QR no es de un cliente de CobroFácil');
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => setAviso(null), 2500);
      return;
    }
    bloqueado.current = true;
    if (temporizador.current) clearTimeout(temporizador.current);
    setAviso(null);
    setCliente(encontrado);
    setFase('tipo');
  };

  const elegirTipo = (t: TipoMovimiento) => {
    setTipo(t);
    setMonto('');
    setConcepto('');
    setFase('monto');
  };

  const guardar = async () => {
    if (!cliente || valor <= 0 || guardando) return;
    setGuardando(true);
    try {
      await agregarMovimiento({
        cliente_id: cliente.id,
        tipo,
        monto: Math.round(valor * 100) / 100,
        concepto: concepto.trim() || undefined,
        fecha: hoyISO(),
        fecha_vencimiento: null,
      });
      setResultado({ sinRed: obtenerEstadoDatos().sinConexion, saldoNuevo });
      setFase('listo');
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const verCliente = () => {
    if (!cliente) return;
    const id = String(cliente.id);
    reiniciar();
    router.push({ pathname: '/clientes/[id]', params: { id } });
  };

  // ---------- Permiso de cámara ----------

  if (!permiso) {
    return <SafeAreaView style={styles.fondoOscuro} />;
  }

  if (!permiso.granted) {
    return (
      <SafeAreaView style={styles.fondoClaro} edges={['top']}>
        <Animated.View entering={animar(FadeInDown.duration(300))} style={styles.permisoCard}>
          <Text style={styles.permisoIcono}>▦</Text>
          <Text style={styles.permisoTitulo}>Escanea tarjetas de clientes</Text>
          <Text style={styles.permisoTexto}>
            Para leer el QR de la tarjeta, CobroFácil necesita usar la cámara.
          </Text>
          <Tocable
            style={styles.btnVerde}
            onPress={() => (permiso.canAskAgain ? pedirPermiso() : Linking.openSettings())}
          >
            <Text style={styles.btnVerdeTexto}>
              {permiso.canAskAgain ? 'Permitir cámara' : 'Abrir ajustes del teléfono'}
            </Text>
          </Tocable>
        </Animated.View>
      </SafeAreaView>
    );
  }

  // ---------- Pantalla principal ----------

  const escaneando = fase === 'escaneando';

  return (
    <View style={styles.fondoOscuro}>
      {/* Solo una cámara activa a la vez: se apaga al salir de la pestaña. */}
      {enfocada && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={linterna}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={escaneando ? alEscanear : undefined}
        />
      )}

      <SafeAreaView style={styles.capa} edges={['top']}>
        <View style={styles.barra}>
          <Text style={styles.barraTitulo}>Escanear tarjeta</Text>
          <Tocable
            style={[styles.btnLinterna, linterna && styles.btnLinternaOn]}
            onPress={() => setLinterna((l) => !l)}
            accessibilityLabel={linterna ? 'Apagar linterna' : 'Encender linterna'}
          >
            <Text style={styles.btnLinternaTexto}>{linterna ? '🔦 On' : '🔦'}</Text>
          </Tocable>
        </View>

        {escaneando && (
          <View style={styles.centro} pointerEvents="none">
            <Animated.View entering={animar(ZoomIn.duration(250))} style={styles.marco}>
              <View style={[styles.esquina, styles.esqTL]} />
              <View style={[styles.esquina, styles.esqTR]} />
              <View style={[styles.esquina, styles.esqBL]} />
              <View style={[styles.esquina, styles.esqBR]} />
            </Animated.View>
            <Text style={styles.pista}>Apunta a la tarjeta del cliente</Text>
          </View>
        )}

        {aviso && (
          <Animated.View
            entering={animar(FadeInDown.duration(200))}
            exiting={animar(FadeOut.duration(200))}
            style={styles.toast}
          >
            <Text style={styles.toastTexto}>{aviso}</Text>
          </Animated.View>
        )}
      </SafeAreaView>

      {!escaneando && cliente && (
        <Animated.View
          entering={animar(FadeIn.duration(200))}
          exiting={animar(FadeOut.duration(200))}
          style={styles.velo}
        >
          <Pressable style={{ flex: 1 }} onPress={fase === 'listo' ? undefined : reiniciar} />
        </Animated.View>
      )}

      {!escaneando && cliente && (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.centrador}
          pointerEvents="box-none"
        >
          {fase === 'tipo' && (
            <Animated.View
              key="tipo"
              entering={animar(ZoomIn.springify().damping(16).mass(0.7))}
              exiting={animar(ZoomOut.duration(150))}
              style={styles.dialogo}
            >
              <View style={styles.cabecera}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarTexto}>{iniciales(cliente.nombre)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nombre} numberOfLines={1}>
                    {cliente.nombre}
                  </Text>
                  <View
                    style={[
                      styles.pildora,
                      { backgroundColor: saldoActual > 0.005 ? '#FDECEA' : '#E6F4EC' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pildoraTexto,
                        { color: saldoActual > 0.005 ? ROJO : VERDE_OSCURO },
                      ]}
                    >
                      Saldo {formatoLempiras(saldoActual)}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.divisor} />
              <Text style={styles.pregunta}>¿Qué vas a anotar?</Text>

              <View style={styles.filaTipos}>
                <Tocable
                  style={[styles.btnTipo, styles.btnTipoFiado]}
                  escala={0.95}
                  onPress={() => elegirTipo('deuda')}
                >
                  <View style={[styles.tipoIcono, { backgroundColor: 'rgba(255,255,255,0.22)' }]}>
                    <Text style={styles.tipoIconoTexto}>＋</Text>
                  </View>
                  <Text style={styles.btnTipoTexto}>Fiado</Text>
                  <Text style={styles.btnTipoSub}>Suma a la deuda</Text>
                </Tocable>
                <Tocable
                  style={[styles.btnTipo, styles.btnTipoAbono]}
                  escala={0.95}
                  onPress={() => elegirTipo('abono')}
                >
                  <View style={[styles.tipoIcono, { backgroundColor: 'rgba(255,255,255,0.22)' }]}>
                    <Text style={styles.tipoIconoTexto}>−</Text>
                  </View>
                  <Text style={styles.btnTipoTexto}>Abono</Text>
                  <Text style={styles.btnTipoSub}>Resta de la deuda</Text>
                </Tocable>
              </View>

              <Tocable style={styles.btnCancelar} onPress={reiniciar}>
                <Text style={styles.btnCancelarTexto}>Cancelar</Text>
              </Tocable>
            </Animated.View>
          )}

          {fase === 'monto' && (
            <Animated.View
              key="monto"
              entering={animar(ZoomIn.springify().damping(16).mass(0.7))}
              exiting={animar(ZoomOut.duration(150))}
              style={[styles.dialogo, styles.dialogoAlto]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                <View style={styles.cabecera}>
                  <Tocable onPress={() => setFase('tipo')} style={styles.btnAtras}>
                    <Text style={styles.btnAtrasTexto}>‹</Text>
                  </Tocable>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.nombreChico} numberOfLines={1}>
                      {cliente.nombre}
                    </Text>
                    <Text style={styles.subChico}>Saldo {formatoLempiras(saldoActual)}</Text>
                  </View>
                  <View
                    style={[
                      styles.pildora,
                      { marginTop: 0, backgroundColor: tipo === 'deuda' ? '#FDECEA' : '#E6F4EC' },
                    ]}
                  >
                    <Text
                      style={[styles.pildoraTexto, { color: tipo === 'deuda' ? ROJO : VERDE_OSCURO }]}
                    >
                      {tipo === 'deuda' ? 'FIADO' : 'ABONO'}
                    </Text>
                  </View>
                </View>

                <View style={styles.cajaMonto}>
                  <Text
                    style={[styles.montoGrande, { color: tipo === 'deuda' ? ROJO : VERDE_OSCURO }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    L {monto || '0'}
                  </Text>
                  <Text style={styles.saldoNuevo}>
                    Nuevo saldo:{' '}
                    <Text style={{ fontWeight: '800', color: '#111' }}>
                      {formatoLempiras(saldoNuevo)}
                    </Text>
                  </Text>
                </View>
                {tipo === 'abono' && valor > saldoActual && saldoActual > 0 && (
                  <Text style={styles.nota}>
                    El abono es mayor que la deuda: quedará saldo a favor.
                  </Text>
                )}

                <View style={styles.filaRapidos}>
                  {RAPIDOS.map((r) => (
                    <Tocable
                      key={r}
                      style={styles.chip}
                      escala={0.92}
                      onPress={() => setMonto(String(Math.round((valor + r) * 100) / 100))}
                    >
                      <Text style={styles.chipTexto}>+{r}</Text>
                    </Tocable>
                  ))}
                </View>

                <View style={styles.teclado}>
                  {TECLAS.map((t) => (
                    <Tocable
                      key={t}
                      style={styles.tecla}
                      escala={0.9}
                      onPress={() => setMonto((m) => teclear(m, t))}
                      onLongPress={t === '⌫' ? () => setMonto('') : undefined}
                    >
                      <Text style={styles.teclaTexto}>{t}</Text>
                    </Tocable>
                  ))}
                </View>

                <TextInput
                  value={concepto}
                  onChangeText={setConcepto}
                  placeholder="Concepto (opcional)"
                  placeholderTextColor="#9AA3A0"
                  maxLength={80}
                  style={styles.concepto}
                />

                <Tocable
                  style={[
                    styles.btnGuardar,
                    { backgroundColor: tipo === 'deuda' ? ROJO : VERDE },
                    (valor <= 0 || guardando) && styles.btnOff,
                  ]}
                  onPress={guardar}
                  disabled={valor <= 0 || guardando}
                >
                  <Text style={styles.btnGuardarTexto}>
                    {guardando
                      ? 'Guardando…'
                      : valor > 0
                        ? `Anotar ${tipo === 'deuda' ? 'fiado' : 'abono'} · ${formatoLempiras(valor)}`
                        : 'Escribe la cantidad'}
                  </Text>
                </Tocable>
              </ScrollView>
            </Animated.View>
          )}

          {fase === 'listo' && resultado && (
            <Animated.View
              key="listo"
              entering={animar(ZoomIn.springify().damping(16).mass(0.7))}
              exiting={animar(ZoomOut.duration(150))}
              style={styles.dialogo}
            >
              <Animated.View
                entering={animar(ZoomIn.delay(140).springify().damping(9))}
                style={[styles.check, { backgroundColor: tipo === 'deuda' ? ROJO : VERDE }]}
              >
                <Text style={styles.checkTexto}>✓</Text>
              </Animated.View>
              <Text style={styles.listoTitulo}>
                {tipo === 'deuda' ? 'Fiado anotado' : 'Abono anotado'}
              </Text>
              <Text style={styles.listoDetalle}>{cliente.nombre}</Text>

              <View style={styles.recibo}>
                <View style={styles.reciboFila}>
                  <Text style={styles.reciboEt}>{tipo === 'deuda' ? 'Fiado' : 'Abono'}</Text>
                  <Text
                    style={[styles.reciboValor, { color: tipo === 'deuda' ? ROJO : VERDE_OSCURO }]}
                  >
                    {tipo === 'deuda' ? '+' : '−'} {formatoLempiras(valor)}
                  </Text>
                </View>
                <View style={styles.reciboFila}>
                  <Text style={styles.reciboEt}>Nuevo saldo</Text>
                  <Text style={styles.reciboValor}>{formatoLempiras(resultado.saldoNuevo)}</Text>
                </View>
              </View>
              {resultado.sinRed && (
                <Text style={styles.nota}>Sin conexión: se subirá cuando vuelva internet.</Text>
              )}

              <View style={[styles.filaTipos, { marginTop: 16 }]}>
                <Tocable style={[styles.btnSec, { flex: 1 }]} onPress={verCliente}>
                  <Text style={styles.btnSecTexto}>Ver cliente</Text>
                </Tocable>
                <Tocable style={[styles.btnVerde, { flex: 1, marginTop: 0 }]} onPress={reiniciar}>
                  <Text style={styles.btnVerdeTexto}>Escanear otro</Text>
                </Tocable>
              </View>
            </Animated.View>
          )}
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

/** "Milagro López" → "ML". */
function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const letras = partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] ?? '?').slice(0, 2);
  return letras.toUpperCase();
}

const MARCO = 240;
const ESQ = 34;

const styles = StyleSheet.create({
  fondoOscuro: { flex: 1, backgroundColor: '#000' },
  fondoClaro: { flex: 1, backgroundColor: '#EDEEED', justifyContent: 'center', padding: 20 },
  capa: { flex: 1 },
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  barraTitulo: { color: '#FFF', fontSize: 20, fontWeight: '800' },
  btnLinterna: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  btnLinternaOn: { backgroundColor: '#F5C518' },
  btnLinternaTexto: { fontSize: 15, color: '#FFF', fontWeight: '800' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  marco: { width: MARCO, height: MARCO },
  esquina: { position: 'absolute', width: ESQ, height: ESQ, borderColor: '#FFF' },
  esqTL: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 18 },
  esqTR: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 18 },
  esqBL: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 18 },
  esqBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 5,
    borderRightWidth: 5,
    borderBottomRightRadius: 18,
  },
  pista: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 16,
    overflow: 'hidden',
  },
  toast: {
    position: 'absolute',
    bottom: 30,
    left: 20,
    right: 20,
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    borderLeftWidth: 5,
    borderLeftColor: ROJO,
  },
  toastTexto: { color: '#111', fontWeight: '700', textAlign: 'center' },
  centrador: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  dialogo: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFF',
    borderRadius: 28,
    padding: 20,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  dialogoAlto: { maxHeight: '96%', paddingBottom: 16 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#E6F4EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTexto: { fontSize: 20, fontWeight: '900', color: VERDE_OSCURO },
  pildora: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 10,
    marginTop: 4,
  },
  pildoraTexto: { fontSize: 13, fontWeight: '800' },
  divisor: { height: 1, backgroundColor: '#EEF1F0', marginVertical: 16 },
  subChico: { fontSize: 12, color: '#6B7472', marginTop: 1 },
  cajaMonto: {
    backgroundColor: '#F7F9F8',
    borderRadius: 20,
    paddingVertical: 12,
    marginTop: 14,
    alignItems: 'center',
  },
  recibo: { backgroundColor: '#F7F9F8', borderRadius: 16, padding: 14, marginTop: 14, gap: 8 },
  reciboFila: { flexDirection: 'row', justifyContent: 'space-between' },
  reciboEt: { fontSize: 14, color: '#6B7472' },
  reciboValor: { fontSize: 15, fontWeight: '800', color: '#111' },
  tipoIcono: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  tipoIconoTexto: { color: '#FFF', fontSize: 26, fontWeight: '900', lineHeight: 30 },
  btnTipoFiado: { backgroundColor: ROJO },
  btnTipoAbono: { backgroundColor: VERDE },
  btnTipoSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '600', marginTop: 2 },
  velo: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,20,15,0.62)' },
  hojaContenedor: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  hoja: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    paddingBottom: 22,
  },
  asa: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#DDE3E1',
    marginBottom: 12,
  },
  et: { fontSize: 11, color: '#6B7472', fontWeight: '800', letterSpacing: 1 },
  nombre: { fontSize: 22, fontWeight: '800', color: '#111' },
  saldoLinea: { fontSize: 15, color: '#444', marginTop: 4 },
  pregunta: { fontSize: 14, fontWeight: '700', color: '#6B7472', marginBottom: 12, textAlign: 'center' },
  filaTipos: { flexDirection: 'row', gap: 12 },
  btnTipo: { flex: 1, borderRadius: 22, paddingVertical: 18, paddingHorizontal: 10, alignItems: 'center' },
  btnTipoIcono: { color: '#FFF', fontSize: 30, fontWeight: '900', lineHeight: 34 },
  btnTipoTexto: { color: '#FFF', fontSize: 20, fontWeight: '800' },
  btnCancelar: { padding: 14, alignItems: 'center', marginTop: 6 },
  btnCancelarTexto: { color: '#6B7472', fontWeight: '700', fontSize: 15 },
  filaTitulo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btnAtras: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F0F2F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnAtrasTexto: { fontSize: 26, color: '#111', marginTop: -3 },
  nombreChico: { fontSize: 17, fontWeight: '800', color: '#111' },
  montoGrande: { fontSize: 44, fontWeight: '900', textAlign: 'center' },
  saldoNuevo: { textAlign: 'center', color: '#6B7472', fontSize: 14, marginTop: 2 },
  nota: { textAlign: 'center', color: '#9A6B00', fontSize: 12, marginTop: 6 },
  filaRapidos: { flexDirection: 'row', gap: 8, marginTop: 12 },
  chip: {
    flex: 1,
    backgroundColor: '#EAF4EE',
    borderRadius: 14,
    paddingVertical: 9,
    alignItems: 'center',
  },
  chipTexto: { color: VERDE_OSCURO, fontWeight: '800', fontSize: 15 },
  teclado: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, gap: 8 },
  tecla: { width: '31%', flexGrow: 1, backgroundColor: '#F4F6F5', borderRadius: 14, paddingVertical: 10, alignItems: 'center' },
  teclaTexto: { fontSize: 22, fontWeight: '700', color: '#111' },
  concepto: {
    backgroundColor: '#F4F6F5',
    borderRadius: 14,
    padding: 12,
    fontSize: 14,
    marginTop: 10,
  },
  btnGuardar: { borderRadius: 16, padding: 16, alignItems: 'center', marginTop: 12 },
  btnGuardarTexto: { color: '#FFF', fontWeight: '800', fontSize: 16 },
  btnOff: { backgroundColor: '#B9C6C1' },
  check: { alignSelf: 'center', width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center' },
  checkTexto: { color: '#FFF', fontSize: 40, fontWeight: '900' },
  listoTitulo: { textAlign: 'center', fontSize: 22, fontWeight: '800', color: '#111', marginTop: 14 },
  listoDetalle: { textAlign: 'center', fontSize: 15, color: '#6B7472', marginTop: 2 },
  listoSaldo: { textAlign: 'center', fontSize: 15, color: '#111', marginTop: 6, marginBottom: 14 },
  btnVerde: {
    backgroundColor: VERDE,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  btnVerdeTexto: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  btnSec: { backgroundColor: '#EAF4EE', borderRadius: 14, padding: 15, alignItems: 'center' },
  btnSecTexto: { color: VERDE_OSCURO, fontWeight: '800', fontSize: 15 },
  permisoCard: { backgroundColor: '#FFF', borderRadius: 22, padding: 24, alignItems: 'center' },
  permisoIcono: { fontSize: 54, color: VERDE },
  permisoTitulo: { fontSize: 20, fontWeight: '800', color: '#111', marginTop: 6 },
  permisoTexto: { fontSize: 14, color: '#6B7472', textAlign: 'center', marginTop: 8 },
});
