import { useEffect } from 'react';
import { supabase } from '@/services/supabase';
import { listarTodosMovimientos, saldoDe, type Movimiento } from '@/services/cobros';
import { DeudaWidget } from './deudaWidget';

export function useWidgetDeudaActualizacion(activo: boolean) {
  useEffect(() => {
    if (!activo) return;

    // 1. Obtener datos iniciales y actualizar widget
    async function actualizarWidget() {
      try {
        // Total por cobrar: mismo cálculo que la lista de clientes
        // (todas las páginas de movimientos y respetando los ajustes «A cero»).
        const movimientos = await listarTodosMovimientos();
        const porCliente = new Map<string, Movimiento[]>();
        for (const m of movimientos) {
          const k = String(m.cliente_id);
          if (!porCliente.has(k)) porCliente.set(k, []);
          porCliente.get(k)!.push(m);
        }
        let totalDeuda = 0;
        for (const movs of porCliente.values()) {
          const saldo = saldoDe(movs);
          if (saldo > 0) totalDeuda += saldo;
        }

        // Obtener últimos 3 clientes con movimientos más recientes
        const { data: ultimosMovimientos, error: ultError } = await supabase
          .from('movimientos')
          .select(`
            cliente_id,
            tipo,
            monto,
            fecha
          `)
          .order('fecha', { ascending: false })
          .limit(3);

        if (ultError) throw ultError;

        // Obtener nombres de clientes
        const clienteIds = [...new Set(ultimosMovimientos?.map((m: any) => m.cliente_id) || [])];
        const { data: clientes, error: cliError } = await supabase
          .from('clientes')
          .select('id, nombre')
          .in('id', clienteIds);

        if (cliError) throw cliError;

        // Mapear clientes con sus movimientos
        const ultimosClientes: {
          id: string;
          nombre: string;
          ultimoMovimiento: string;
          tipo: 'deuda' | 'abono';
          monto: number;
        }[] =clienteIds.map((id: string) => {
          const movimientosCliente = ultimosMovimientos?.filter(
            (m: any) => m.cliente_id === id
          ) || [];

          const ultimo = movimientosCliente[0];
          const cliente = clientes?.find((c: any) => c.id === id);

          return {
            id,
            nombre: cliente?.nombre || 'Desconocido',
            ultimoMovimiento: ultimo?.fecha || '',
            tipo: ultimo?.tipo || 'deuda',
            monto: Number(ultimo?.monto) || 0,
          };
        });

        // Limitar a 3
        const ultimosClientesLimitados = ultimosClientes.slice(0, 3);

        // Actualizar widget
        DeudaWidget.updateSnapshot({
          totalDeuda: Math.max(0, totalDeuda),
          ultimosClientes: ultimosClientesLimitados,
        });
      } catch (error) {
        console.error('Error actualizando widget de deuda:', error);
      }
    }

    // Actualizar al montar
    actualizarWidget();

    // 2. Configurar listener de tiempo real para actualizaciones
    const channel = supabase
      .channel('deuda_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'movimientos',
        },
        () => {
          // Cuando hay cambio en movimientos, actualizar widget
          actualizarWidget();
        }
      )
      .subscribe();

    // Limpiar listener al desmontar
    return () => {
      channel.unsubscribe();
    };
  }, [activo]);
}