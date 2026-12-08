import { Text, VStack, HStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

type WidgetProps = {
  totalDeuda: number;
  ultimosClientes: {
    id: string;
    nombre: string;
    ultimoMovimiento: string;
    tipo: 'deuda' | 'abono';
    monto: number;
  }[];
};

const DeudaWidgetVista = (props: WidgetProps) => {
  'widget';

  const { totalDeuda, ultimosClientes } = props;

  return (
    <VStack spacing={12}>
      <Text modifiers={[font({ size: 32, weight: 'bold' }), foregroundStyle('#1a1a1a')]}>
        {`L ${totalDeuda.toFixed(2)}`}
      </Text>

      <Text modifiers={[font({ size: 12 }), foregroundStyle('#666666')]}>Deuda total</Text>

      <HStack spacing={8}>
        {ultimosClientes.map((cliente) => (
          <VStack key={cliente.id}>
            <Text modifiers={[font({ size: 10 }), foregroundStyle('#333333')]}>
              {cliente.nombre}
            </Text>
            <Text
              modifiers={[
                font({ size: 10 }),
                foregroundStyle(cliente.tipo === 'deuda' ? '#e53935' : '#2e7d32'),
              ]}
            >
              {`${cliente.tipo}: L ${cliente.monto.toFixed(2)}`}
            </Text>
          </VStack>
        ))}
      </HStack>
    </VStack>
  );
};

export const DeudaWidget = createWidget<WidgetProps>('DeudaWidget', DeudaWidgetVista);
