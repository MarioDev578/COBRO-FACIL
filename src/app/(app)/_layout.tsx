import { Tabs } from 'expo-router';
import { Text, View, type ColorValue } from 'react-native';

const VERDE = '#137846';
const GRIS = '#9AA3A0';

function Icono({ letra, color }: { letra: string; color: ColorValue }) {
  return <Text style={{ fontSize: 22, color }}>{letra}</Text>;
}

function BotonCentral({ focused, icono }: { focused: boolean; icono: string }) {
  return (
    <View
      style={{
        width: 58,
        height: 58,
        borderRadius: 29,
        backgroundColor: focused ? '#0C5B37' : VERDE,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: -22,
        borderWidth: 3,
        borderColor: '#FFFFFF',
      }}
    >
      <Text style={{ fontSize: 24, color: '#FFFFFF', fontWeight: '900' }}>{icono}</Text>
    </View>
  );
}

export default function AppTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Desliza suavemente al cambiar de pestaña en lugar de un corte brusco.
        animation: 'shift',
        tabBarActiveTintColor: VERDE,
        tabBarInactiveTintColor: GRIS,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E5E8E7',
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          tabBarIcon: ({ color }) => <Icono letra="⌂" color={color} />,
        }}
      />
      <Tabs.Screen
        name="clientes"
        options={{
          title: 'Clientes',
          tabBarIcon: ({ color }) => <Icono letra="👥" color={color} />,
        }}
      />
      <Tabs.Screen
        name="clientes/[id]"
        options={{
          href: null,
          title: 'Detalle',
        }}
      />
      <Tabs.Screen
        name="voz"
        options={{
          title: 'Voz',
          tabBarIcon: ({ focused }) => <BotonCentral focused={focused} icono="🎙" />,
        }}
      />
      <Tabs.Screen
        name="escanear"
        options={{
          title: 'QR',
          tabBarIcon: ({ focused }) => <BotonCentral focused={focused} icono="▦" />,
        }}
      />
      <Tabs.Screen
        name="reportes"
        options={{
          title: 'Reportes',
          tabBarIcon: ({ color }) => <Icono letra="▤" color={color} />,
        }}
      />
      <Tabs.Screen
        name="ajustes"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ color }) => <Icono letra="⚙" color={color} />,
        }}
      />
    </Tabs>
  );
}
