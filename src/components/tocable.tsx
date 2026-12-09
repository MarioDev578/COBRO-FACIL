import type { ComponentProps } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const PressableAnimado = Animated.createAnimatedComponent(Pressable);

type PropsAnimadas = ComponentProps<typeof Animated.View>;

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Cuánto se encoge al tocar (0.97 = 3 %). */
  escala?: number;
  /** Animación al aparecer (ver services/animaciones). */
  entering?: PropsAnimadas['entering'];
  /** Animación al cambiar de posición (ej. al filtrar u ordenar). */
  layout?: PropsAnimadas['layout'];
};

/**
 * Reemplazo de TouchableOpacity: se encoge un poco al tocar y rebota al soltar.
 * La animación corre en el hilo de UI, así que responde al instante aunque
 * JavaScript esté ocupado.
 */
export default function Tocable({
  style,
  escala = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  entering,
  layout,
  ...resto
}: Props) {
  const reducir = useReducedMotion();
  const s = useSharedValue(1);
  const o = useSharedValue(1);

  const animado = useAnimatedStyle(() => ({
    transform: [{ scale: s.get() }],
    opacity: o.get(),
  }));

  const boton = (
    <PressableAnimado
      {...resto}
      disabled={disabled}
      style={[style, animado]}
      onPressIn={(e) => {
        if (reducir) o.set(0.7);
        else {
          s.set(withTiming(escala, { duration: 90 }));
          o.set(withTiming(0.85, { duration: 90 }));
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (reducir) o.set(1);
        else {
          s.set(withSpring(1, { damping: 14, stiffness: 320 }));
          o.set(withTiming(1, { duration: 140 }));
        }
        onPressOut?.(e);
      }}
    />
  );

  // La animación de entrada/reacomodo va en una capa exterior para no
  // pisar la escala y opacidad del toque.
  if (!entering && !layout) return boton;
  return (
    <Animated.View entering={entering} layout={layout}>
      {boton}
    </Animated.View>
  );
}
