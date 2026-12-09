import { useEffect } from 'react';
import { saldoDe, type Movimiento } from '@/services/cobros';
import { useDatos } from '@/services/datos';
import { DeudaWidget } from './deudaWidget';

/** Mantiene el widget al día usando los mismos datos (y caché) que la app. */
export function useWidgetDeudaActualizacion(activo: boolean) {
  const { listo, clientes, movs } = useDatos();

  useEffect(() => {
    if (!activo || !listo) return;
    const t = setTimeout(() => {
      try {
        const porCliente = new Map<string, Movimiento[]>();
        for (const m of movs) {
          const k = String(m.cliente_id);
          if (!porCliente.has(k)) porCliente.set(k, []);
          porCliente.get(k)!.push(m);
        }
        let totalDeuda = 0;
        for (const c of clientes) {
          const saldo = saldoDe(porCliente.get(String(c.id)) ?? []);
          if (saldo > 0) totalDeuda += saldo;
        }

        // movs ya viene ordenado del más reciente al más antiguo.
        const nombres = new Map(clientes.map((c) => [String(c.id), c.nombre]));
        const vistos = new Set<string>();
        const ultimosClientes: {
          id: string;
          nombre: string;
          ultimoMovimiento: string;
          tipo: 'deuda' | 'abono';
          monto: number;
        }[] = [];
        for (const m of movs) {
          const id = String(m.cliente_id);
          if (vistos.has(id) || !nombres.has(id)) continue;
          vistos.add(id);
          ultimosClientes.push({
            id,
            nombre: nombres.get(id)!,
            ultimoMovimiento: m.fecha,
            tipo: m.tipo,
            monto: m.monto,
          });
          if (ultimosClientes.length === 3) break;
        }

        DeudaWidget.updateSnapshot({ totalDeuda, ultimosClientes });
      } catch (error) {
        console.error('Error actualizando widget de deuda:', error);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [activo, listo, clientes, movs]);
}
