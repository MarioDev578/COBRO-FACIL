import { useMemo } from 'react';
import { View } from 'react-native';
import { matrizQR } from '@/services/tarjeta';

type Props = {
  texto: string;
  /** Ancho y alto en puntos, sin contar el margen blanco. */
  tamano: number;
  color?: string;
};

/**
 * Dibuja un QR con vistas normales (sin librerías nativas).
 * Une los módulos oscuros seguidos de cada fila para usar pocas vistas.
 */
export default function QRVista({ texto, tamano, color = '#0C5B37' }: Props) {
  const filas = useMemo(() => {
    const m = matrizQR(texto);
    return m.map((fila) => {
      const tramos: { inicio: number; largo: number }[] = [];
      let c = 0;
      while (c < fila.length) {
        if (!fila[c]) {
          c++;
          continue;
        }
        const inicio = c;
        while (c < fila.length && fila[c]) c++;
        tramos.push({ inicio, largo: c - inicio });
      }
      return tramos;
    });
  }, [texto]);

  const n = filas.length || 1;
  const modulo = tamano / n;
  const margen = modulo * 3;

  return (
    <View
      style={{
        width: tamano + margen * 2,
        height: tamano + margen * 2,
        padding: margen,
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
      }}
    >
      {filas.map((tramos, r) => (
        <View key={r} style={{ height: modulo, width: tamano }}>
          {tramos.map((t) => (
            <View
              key={t.inicio}
              style={{
                position: 'absolute',
                left: t.inicio * modulo,
                width: t.largo * modulo + 0.5,
                height: modulo + 0.5,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
