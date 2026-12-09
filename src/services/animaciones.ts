import { FadeIn, FadeInDown, LinearTransition, ReduceMotion } from 'react-native-reanimated';

/**
 * Animaciones compartidas: cortas (≤ 300 ms) para que la app se sienta suave
 * sin hacer esperar. Respetan "Reducir movimiento" del teléfono.
 */

/** Filas de una lista: aparecen subiendo, en cascada solo las primeras 10. */
export function entradaFila(indice: number) {
  return FadeInDown.delay(Math.min(indice, 10) * 35)
    .duration(260)
    .reduceMotion(ReduceMotion.System);
}

/** Tarjetas y bloques: aparición suave. */
export const entradaSuave = FadeIn.duration(220).reduceMotion(ReduceMotion.System);

/** Reacomodo de filas al filtrar, ordenar o al agregar un movimiento. */
export const reacomodo = LinearTransition.duration(220).reduceMotion(ReduceMotion.System);
