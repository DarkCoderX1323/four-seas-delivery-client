import pool from "../config/database";
import { getStoreSettingsFromDb } from "./zone.repository";

export interface DbOrderItemInput {
  idProducto?: string | number;
  nombre: string;
  precio: number;
  cantidad: number;
  observaciones?: string;
}

export interface CreateOrderDbInput {
  idUsuarioCliente: number;
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: DbOrderItemInput[];
  subtotal: number;
  costoEnvio: number;
  total: number;
  metodoPago: string;
  comentarios?: string;
  codigoPromocion?: string;
  descuento?: number;
  puntosCanjeados?: number;
}

export interface OrderRecord {
  idPedido: number;
  idUsuarioCliente: string | null;
  clienteUsuario: string | null;
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: Array<{
    idProducto: string;
    nombre: string;
    precio: number;
    cantidad: number;
    observaciones?: string;
  }>;
  subtotal: number;
  costoEnvio: number;
  codigoPromocion?: string;
  descuento?: number;
  puntosCanjeados?: number;
  descuentoPuntos?: number;
  total: number;
  metodoPago: string;
  comentarios?: string;
  estado: string;
  fechaHora: string;
  idMotorizado?: string | null;
  motorizadoAsignado?: string;
  pagoConfirmado: boolean;
  pagoConfirmadoPor?: string;
  fechaPagoConfirmado?: string;
  incidenciaEntrega?: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  };
  comprobante?: {
    idComprobante: string;
    fecha: string;
    montoTotal: number;
  };
  boletaEmailEnvio?: {
    enviada: boolean;
    correoDestino: string;
    fechaHora: string;
    asunto: string;
    reenvios: number;
  };
  historialEstados: Array<{
    estado: string;
    fechaHora: string;
    usuario: string;
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }>;
}

const mapOrderRows = async (
  whereClause: string,
  params: unknown[],
  limit = 100
): Promise<OrderRecord[]> => {
  const limitParam = params.length + 1;
  const orderQuery = `
    SELECT
      p.id_pedido AS "idPedido",
      p.id_usuario_cliente AS "idUsuarioCliente",
      u_cli.nombre_usuario AS "clienteUsuario",
      c.nombre AS "clienteNombre",
      c.telefono AS "clienteTelefono",
      COALESCE(p.email_cliente, c.email, u_cli.email) AS "clienteEmail",
      p.direccion_entrega AS "direccionEntrega",
      p.referencia_entrega AS "referenciaEntrega",
      p.distrito_entrega AS "distritoEntrega",
      p.subtotal::float8 AS subtotal,
      p.costo_envio::float8 AS "costoEnvio",
      p.codigo_promocion AS "codigoPromocion",
      COALESCE(p.descuento, 0)::float8 AS descuento,
      COALESCE(p.puntos_canjeados, 0)::int AS "puntosCanjeados",
      COALESCE(p.descuento_puntos, 0)::float8 AS "descuentoPuntos",
      p.total::float8 AS total,
      p.metodo_pago AS "metodoPago",
      p.comentarios,
      p.estado,
      p.fecha_hora AS "fechaHora",
      p.id_motorizado AS "idMotorizado",
      u_moto.nombre_completo AS "motorizadoAsignado",
      p.pago_confirmado AS "pagoConfirmado",
      p.pago_confirmado_por AS "pagoConfirmadoPor",
      p.fecha_pago_confirmado AS "fechaPagoConfirmado",
      p.motivo_no_entrega AS "motivoNoEntrega",
      p.detalle_no_entrega AS "detalleNoEntrega",
      p.evidencia_foto AS "evidenciaFoto",
      p.evidencia_nombre AS "evidenciaNombre",
      comp.serie_numero AS "serieComprobante",
      comp.fecha_emision AS "fechaComprobante",
      comp.monto_total::float8 AS "montoComprobante",
      comp.enviado_correo AS "boletaEnviadaCorreo",
      comp.correo_destino AS "boletaCorreoDestino",
      comp.fecha_envio_correo AS "boletaFechaEnvio",
      comp.reenvios_correo AS "boletaReenvios"
    FROM public.pedido p
    JOIN public.cliente c ON c.id_cliente = p.id_cliente
    LEFT JOIN public.usuario u_cli ON u_cli.id_usuario = p.id_usuario_cliente
    LEFT JOIN public.usuario u_moto ON u_moto.id_usuario = p.id_motorizado
    LEFT JOIN public.comprobante comp ON comp.id_pedido = p.id_pedido
    ${whereClause}
    ORDER BY p.fecha_hora DESC, p.id_pedido DESC
    LIMIT $${limitParam};
  `;

  const ordersRes = await pool.query(orderQuery, [...params, limit]);
  if (ordersRes.rows.length === 0) return [];

  const orderIds = ordersRes.rows.map((r) => r.idPedido);

  const itemsRes = await pool.query(
    `
    SELECT
      d.id_pedido AS "idPedido",
      d.id_producto AS "idProducto",
      pr.nombre,
      d.precio_unitario::float8 AS precio,
      d.cantidad,
      d.observaciones
    FROM public.detalle_pedido d
    JOIN public.producto pr ON pr.id_producto = d.id_producto
    WHERE d.id_pedido = ANY($1::bigint[])
    ORDER BY d.id_detalle;
    `,
    [orderIds]
  );

  const historyRes = await pool.query(
    `
    SELECT
      h.id_pedido AS "idPedido",
      h.estado_nuevo AS estado,
      h.fecha_hora AS "fechaHora",
      u.nombre_completo AS usuario,
      h.nota,
      h.evidencia_foto AS "evidenciaFoto",
      h.evidencia_nombre AS "evidenciaNombre"
    FROM public.pedido_estado_historial h
    JOIN public.usuario u ON u.id_usuario = h.id_usuario
    WHERE h.id_pedido = ANY($1::bigint[])
    ORDER BY h.fecha_hora ASC, h.id_historial ASC;
    `,
    [orderIds]
  );

  const itemsByOrder = new Map<number, OrderRecord["items"]>();
  for (const row of itemsRes.rows) {
    const list = itemsByOrder.get(row.idPedido) || [];
    list.push({
      idProducto: String(row.idProducto),
      nombre: row.nombre,
      precio: Number(row.precio),
      cantidad: Number(row.cantidad),
      observaciones: row.observaciones || undefined
    });
    itemsByOrder.set(row.idPedido, list);
  }

  const historyByOrder = new Map<number, OrderRecord["historialEstados"]>();
  for (const row of historyRes.rows) {
    const list = historyByOrder.get(row.idPedido) || [];
    list.push({
      estado: row.estado,
      fechaHora: new Date(row.fechaHora).toISOString(),
      usuario: row.usuario,
      nota: row.nota || undefined,
      evidenciaFoto: row.evidenciaFoto || undefined,
      evidenciaNombre: row.evidenciaNombre || undefined
    });
    historyByOrder.set(row.idPedido, list);
  }

  return ordersRes.rows.map((r) => ({
    idPedido: Number(r.idPedido),
    idUsuarioCliente: r.idUsuarioCliente ? String(r.idUsuarioCliente) : null,
    clienteUsuario: r.clienteUsuario || null,
    cliente: {
      nombre: r.clienteNombre,
      telefono: r.clienteTelefono,
      email: r.clienteEmail || undefined,
      direccion: r.direccionEntrega,
      referencia: r.referenciaEntrega || undefined,
      distrito: r.distritoEntrega
    },
    items: itemsByOrder.get(r.idPedido) || [],
    subtotal: Number(r.subtotal),
    costoEnvio: Number(r.costoEnvio),
    codigoPromocion: r.codigoPromocion || undefined,
    descuento: Number(r.descuento || 0),
    puntosCanjeados: Number(r.puntosCanjeados || 0),
    descuentoPuntos: Number(r.descuentoPuntos || 0),
    total: Number(r.total),
    metodoPago: r.metodoPago,
    comentarios: r.comentarios || undefined,
    estado: r.estado,
    fechaHora: new Date(r.fechaHora).toISOString(),
    idMotorizado: r.idMotorizado ? String(r.idMotorizado) : null,
    motorizadoAsignado: r.motorizadoAsignado || undefined,
    pagoConfirmado: Boolean(r.pagoConfirmado),
    pagoConfirmadoPor: r.pagoConfirmadoPor || undefined,
    fechaPagoConfirmado: r.fechaPagoConfirmado
      ? new Date(r.fechaPagoConfirmado).toISOString()
      : undefined,
    incidenciaEntrega: r.motivoNoEntrega
      ? {
          motivo: r.motivoNoEntrega,
          detalle: r.detalleNoEntrega || "",
          evidenciaFoto: r.evidenciaFoto || undefined,
          evidenciaNombre: r.evidenciaNombre || undefined
        }
      : undefined,
    comprobante:
      r.estado === "ENTREGADO" && r.pagoConfirmado && r.serieComprobante
        ? {
            idComprobante: r.serieComprobante,
            fecha: new Date(r.fechaComprobante).toLocaleDateString("es-PE"),
            montoTotal: Number(r.montoComprobante)
          }
        : undefined,
    boletaEmailEnvio:
      r.estado === "ENTREGADO" && r.pagoConfirmado && r.boletaEnviadaCorreo
        ? {
            enviada: Boolean(r.boletaEnviadaCorreo),
            correoDestino: r.boletaCorreoDestino || r.clienteEmail || "",
            fechaHora: r.boletaFechaEnvio
              ? new Date(r.boletaFechaEnvio).toISOString()
              : "",
            asunto: `Comprobante Interno ${r.serieComprobante} - Four Seas`,
            reenvios: Number(r.boletaReenvios || 1)
          }
        : undefined,
    historialEstados: historyByOrder.get(r.idPedido) || []
  }));
};

export const findOrdersByClientUser = async (
  idUsuarioCliente: number
): Promise<OrderRecord[]> => {
  return mapOrderRows("WHERE p.id_usuario_cliente = $1", [idUsuarioCliente]);
};

export const findAllOrders = async (): Promise<OrderRecord[]> => {
  return mapOrderRows("", []);
};

export const findOrderById = async (
  idPedido: number
): Promise<OrderRecord | null> => {
  const rows = await mapOrderRows("WHERE p.id_pedido = $1", [idPedido]);
  return rows[0] ?? null;
};

export const createOrderInDb = async (
  data: CreateOrderDbInput
): Promise<OrderRecord> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const settings = await getStoreSettingsFromDb();
    if (!settings.isStoreOpen) {
      throw new Error(`El restaurante está en pausa operativa: ${settings.closedReason}`);
    }

    // 1. Obtener o registrar ficha de cliente vinculada a la cuenta
    let idCliente: number;
    const existingClient = await client.query<{ id_cliente: number }>(
      `SELECT id_cliente FROM public.cliente WHERE id_usuario = $1 LIMIT 1;`,
      [data.idUsuarioCliente]
    );

    if (existingClient.rows[0]) {
      idCliente = existingClient.rows[0].id_cliente;
      await client.query(
        `UPDATE public.cliente SET nombre = $2, email = COALESCE($3, email), telefono = $4, direccion = $5, distrito = $6 WHERE id_cliente = $1;`,
        [
          idCliente,
          data.cliente.nombre,
          data.cliente.email || null,
          data.cliente.telefono,
          data.cliente.direccion,
          data.cliente.distrito
        ]
      );
    } else {
      const insertedClient = await client.query<{ id_cliente: number }>(
        `
        INSERT INTO public.cliente (id_usuario, nombre, email, telefono, direccion, distrito)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id_cliente;
        `,
        [
          data.idUsuarioCliente,
          data.cliente.nombre,
          data.cliente.email || null,
          data.cliente.telefono,
          data.cliente.direccion,
          data.cliente.distrito
        ]
      );
      idCliente = insertedClient.rows[0].id_cliente;
    }

    // 2. Resolver zona de delivery desde configuración persistida
    const zoneMatch = await client.query<{
      id_zona: number;
      nombre: string;
      tarifa: number;
      pedido_minimo: number;
      activa: boolean;
    }>(
      `
      SELECT
        id_zona,
        nombre,
        tarifa::float8 AS tarifa,
        COALESCE(pedido_minimo, 20)::float8 AS pedido_minimo,
        activa
      FROM public.zona_delivery
      WHERE LOWER(nombre) = LOWER($1)
         OR LOWER(REGEXP_REPLACE(nombre, '\\s*\\(.*?\\)', '', 'g')) = LOWER(REGEXP_REPLACE($1, '\\s*\\(.*?\\)', '', 'g'))
      ORDER BY id_zona ASC
      LIMIT 1;
      `,
      [data.cliente.distrito.trim()]
    );

    let idZona: number;
    let zoneName = data.cliente.distrito.trim();
    let zoneTarifa = 0;
    let zonePedidoMinimo = 0;

    if (zoneMatch.rows[0]) {
      const z = zoneMatch.rows[0];
      if (!z.activa) {
        throw new Error(`La zona de entrega "${z.nombre}" no tiene cobertura activa en este momento`);
      }
      idZona = z.id_zona;
      zoneName = z.nombre;
      zoneTarifa = Number(z.tarifa);
      zonePedidoMinimo = Number(z.pedido_minimo);
    } else {
      throw new Error(`La zona de entrega "${data.cliente.distrito}" no está configurada o habilitada`);
    }

    // 3. Resolver productos y calcular subtotal real en servidor
    const resolvedItems: Array<{
      idProducto: number;
      cantidad: number;
      precioUnitario: number;
      itemSubtotal: number;
      observaciones: string | null;
    }> = [];

    let serverSubtotal = 0;

    for (const item of data.items) {
      if (!Number.isInteger(item.cantidad) || item.cantidad <= 0) {
        throw new Error(`Cantidad inválida para el plato "${item.nombre}"`);
      }

      let resolvedProd: { id_producto: number; precio: number; disponible: boolean; nombre: string } | null = null;

      if (item.idProducto && /^\d+$/.test(String(item.idProducto))) {
        const prodCheck = await client.query<{
          id_producto: number;
          precio: number;
          disponible: boolean;
          nombre: string;
        }>(
          `SELECT id_producto, precio::float8 AS precio, disponible, nombre FROM public.producto WHERE id_producto = $1 LIMIT 1;`,
          [Number(item.idProducto)]
        );
        if (prodCheck.rows[0]) resolvedProd = prodCheck.rows[0];
      }

      if (!resolvedProd) {
        const prodByName = await client.query<{
          id_producto: number;
          precio: number;
          disponible: boolean;
          nombre: string;
        }>(
          `SELECT id_producto, precio::float8 AS precio, disponible, nombre FROM public.producto WHERE LOWER(nombre) = LOWER($1) LIMIT 1;`,
          [item.nombre]
        );
        if (prodByName.rows[0]) resolvedProd = prodByName.rows[0];
      }

      let idProducto: number;
      let unitPrice: number;

      if (resolvedProd) {
        if (!resolvedProd.disponible) {
          throw new Error(`El plato "${resolvedProd.nombre}" no está disponible en este momento`);
        }
        idProducto = resolvedProd.id_producto;
        unitPrice = Number(resolvedProd.precio);
      } else {
        const fallbackPrice = Number(item.precio);
        if (!Number.isFinite(fallbackPrice) || fallbackPrice < 0) {
          throw new Error(`Precio inválido para el plato "${item.nombre}"`);
        }
        const catRes = await client.query<{ id_categoria: number }>(
          `
          INSERT INTO public.categoria (nombre)
          VALUES ('Platos a la Carta')
          ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
          RETURNING id_categoria;
          `
        );
        const prodInsert = await client.query<{ id_producto: number }>(
          `
          INSERT INTO public.producto (id_categoria, nombre, precio, disponible)
          VALUES ($1, $2, $3, TRUE)
          RETURNING id_producto;
          `,
          [catRes.rows[0].id_categoria, item.nombre, fallbackPrice]
        );
        idProducto = prodInsert.rows[0].id_producto;
        unitPrice = fallbackPrice;
      }

      const itemSubtotal = Number((item.cantidad * unitPrice).toFixed(2));
      serverSubtotal = Number((serverSubtotal + itemSubtotal).toFixed(2));
      resolvedItems.push({
        idProducto,
        cantidad: item.cantidad,
        precioUnitario: unitPrice,
        itemSubtotal,
        observaciones: item.observaciones || null
      });
    }

    if (serverSubtotal < zonePedidoMinimo) {
      throw new Error(
        `El pedido mínimo para envíos a ${zoneName} es de S/ ${zonePedidoMinimo.toFixed(2)}`
      );
    }

    const freeThreshold = settings.freeDeliveryThreshold;
    const serverCostoEnvio =
      freeThreshold > 0 && serverSubtotal >= freeThreshold ? 0 : Number(zoneTarifa.toFixed(2));

    const promoCodeClean = data.codigoPromocion?.trim().toUpperCase() || null;
    const discountAmount =
      data.descuento !== undefined && Number.isFinite(Number(data.descuento))
        ? Math.max(0, Number(Number(data.descuento).toFixed(2)))
        : 0;

    // Canje real de puntos de fidelización (1 punto = S/ 1.00 hasta el subtotal neto)
    const requestedPts = Math.max(0, Math.floor(Number(data.puntosCanjeados || 0)));
    let redeemedPts = 0;
    let pointsDiscount = 0;

    if (requestedPts > 0 && data.idUsuarioCliente) {
      const userPtsRes = await client.query<{ puntos_acumulados: number }>(
        `SELECT COALESCE(puntos_acumulados, 0)::int AS puntos_acumulados FROM public.usuario WHERE id_usuario = $1 FOR UPDATE;`,
        [data.idUsuarioCliente]
      );
      const availablePts = userPtsRes.rows[0]?.puntos_acumulados ?? 0;
      const maxSubtotalRedeemable = Math.max(0, Math.floor(serverSubtotal - discountAmount));
      redeemedPts = Math.min(requestedPts, availablePts, maxSubtotalRedeemable);
      if (redeemedPts > 0) {
        pointsDiscount = Number(redeemedPts.toFixed(2));
        await client.query(
          `UPDATE public.usuario SET puntos_acumulados = GREATEST(0, COALESCE(puntos_acumulados, 0) - $2) WHERE id_usuario = $1;`,
          [data.idUsuarioCliente, redeemedPts]
        );
      }
    }

    const finalTotal = Math.max(
      0,
      Number((serverSubtotal - discountAmount - pointsDiscount + serverCostoEnvio).toFixed(2))
    );

    // 4. Crear pedido con importes calculados en servidor, pago_confirmado = FALSE y SIN comprobante
    const orderInsert = await client.query<{ id_pedido: number }>(
      `
      INSERT INTO public.pedido (
        id_cliente,
        id_usuario,
        id_usuario_cliente,
        id_zona,
        estado,
        direccion_entrega,
        referencia_entrega,
        distrito_entrega,
        email_cliente,
        subtotal,
        costo_envio,
        total,
        metodo_pago,
        comentarios,
        codigo_promocion,
        descuento,
        puntos_canjeados,
        descuento_puntos,
        pago_confirmado
      )
      VALUES ($1, $2, $2, $3, 'PENDIENTE', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, FALSE)
      RETURNING id_pedido;
      `,
      [
        idCliente,
        data.idUsuarioCliente,
        idZona,
        data.cliente.direccion,
        data.cliente.referencia || null,
        zoneName,
        data.cliente.email || null,
        serverSubtotal,
        serverCostoEnvio,
        finalTotal,
        data.metodoPago,
        data.comentarios || null,
        promoCodeClean,
        discountAmount,
        redeemedPts,
        pointsDiscount
      ]
    );

    const idPedido = orderInsert.rows[0].id_pedido;

    if (promoCodeClean) {
      await client.query(
        `
        UPDATE public.promocion
        SET
          usos = usos + 1,
          ingresos_recuperados = ingresos_recuperados + $2
        WHERE UPPER(codigo) = UPPER($1);
        `,
        [promoCodeClean, finalTotal]
      );
    }

    // 5. Insertar detalles validados
    for (const item of resolvedItems) {
      await client.query(
        `
        INSERT INTO public.detalle_pedido (
          id_pedido,
          id_producto,
          cantidad,
          precio_unitario,
          subtotal,
          observaciones
        )
        VALUES ($1, $2, $3, $4, $5, $6);
        `,
        [
          idPedido,
          item.idProducto,
          item.cantidad,
          item.precioUnitario,
          item.itemSubtotal,
          item.observaciones
        ]
      );
    }

    // 6. Registrar historial inicial
    await client.query(
      `
      INSERT INTO public.pedido_estado_historial (
        id_pedido,
        id_usuario,
        estado_anterior,
        estado_nuevo,
        nota
      )
      VALUES ($1, $2, NULL, 'PENDIENTE', 'Pedido registrado por el cliente. Pendiente de confirmación y cobro.');
      `,
      [idPedido, data.idUsuarioCliente]
    );

    await client.query("COMMIT");

    const created = await findOrderById(idPedido);
    if (!created) {
      throw new Error("No se pudo recuperar el pedido creado");
    }
    return created;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const assignRiderInDb = async (
  idPedido: number,
  idUsuarioActor: number,
  actorName: string,
  options: { idMotorizado?: number; motorizadoNombre?: string }
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const orderRes = await client.query<{ estado: string }>(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!orderRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const currentEstado = orderRes.rows[0].estado;
    if (currentEstado === "CANCELADO" || currentEstado === "ENTREGADO" || currentEstado === "NO_ENTREGADO") {
      throw new Error(`No se puede asignar motorizado a un pedido en estado ${currentEstado}`);
    }

    let riderRow: { id_usuario: number; nombre_completo: string } | undefined;

    if (options.idMotorizado && Number.isInteger(options.idMotorizado) && options.idMotorizado > 0) {
      const res = await client.query<{ id_usuario: number; nombre_completo: string }>(
        `SELECT id_usuario, nombre_completo FROM public.usuario WHERE id_usuario = $1 AND rol = 'MOTORIZADO' AND activo = TRUE LIMIT 1;`,
        [options.idMotorizado]
      );
      riderRow = res.rows[0];
    } else if (options.motorizadoNombre?.trim()) {
      const cleanName = options.motorizadoNombre.replace(/\s*\(.*?\)/g, "").trim();
      const res = await client.query<{ id_usuario: number; nombre_completo: string }>(
        `
        SELECT id_usuario, nombre_completo
        FROM public.usuario
        WHERE rol = 'MOTORIZADO'
          AND activo = TRUE
          AND (
            LOWER(nombre_completo) = LOWER($1)
            OR LOWER(nombre_usuario) = LOWER($1)
          )
        LIMIT 1;
        `,
        [cleanName]
      );
      riderRow = res.rows[0];
    }

    if (!riderRow) {
      throw new Error("El motorizado seleccionado no existe o no está activo");
    }

    await client.query(
      `UPDATE public.pedido SET id_motorizado = $2 WHERE id_pedido = $1;`,
      [idPedido, riderRow.id_usuario]
    );

    // estado_anterior es NULL para cumplir chk_historial_cambio cuando el estado no cambia
    await client.query(
      `
      INSERT INTO public.pedido_estado_historial (
        id_pedido,
        id_usuario,
        estado_anterior,
        estado_nuevo,
        nota
      )
      VALUES ($1, $2, NULL, $3, $4);
      `,
      [
        idPedido,
        idUsuarioActor,
        currentEstado,
        `Motorizado asignado: ${riderRow.nombre_completo} (por ${actorName})`
      ]
    );

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const updateOrderStatusInDb = async (
  idPedido: number,
  nuevoEstado: string,
  idUsuarioActor: number,
  nota?: string
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const currentRes = await client.query<{
      estado: string;
      id_usuario_cliente: number | null;
      puntos_canjeados: number;
    }>(
      `SELECT estado, id_usuario_cliente, COALESCE(puntos_canjeados, 0)::int AS puntos_canjeados FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;

    if (nuevoEstado === "CANCELADO") {
      await client.query(
        `UPDATE public.pedido SET estado = 'CANCELADO', pago_confirmado = FALSE WHERE id_pedido = $1;`,
        [idPedido]
      );
      await client.query(
        `DELETE FROM public.comprobante WHERE id_pedido = $1;`,
        [idPedido]
      );
      if (
        estadoAnterior !== "CANCELADO" &&
        currentRes.rows[0].id_usuario_cliente &&
        currentRes.rows[0].puntos_canjeados > 0
      ) {
        await client.query(
          `UPDATE public.usuario SET puntos_acumulados = COALESCE(puntos_acumulados, 0) + $2 WHERE id_usuario = $1;`,
          [currentRes.rows[0].id_usuario_cliente, currentRes.rows[0].puntos_canjeados]
        );
      }
    } else {
      await client.query(
        `UPDATE public.pedido SET estado = $2 WHERE id_pedido = $1;`,
        [idPedido, nuevoEstado]
      );
    }

    if (estadoAnterior !== nuevoEstado) {
      await client.query(
        `
        INSERT INTO public.pedido_estado_historial (
          id_pedido,
          id_usuario,
          estado_anterior,
          estado_nuevo,
          nota
        )
        VALUES ($1, $2, $3, $4, $5);
        `,
        [
          idPedido,
          idUsuarioActor,
          estadoAnterior,
          nuevoEstado,
          nota || `Estado actualizado a ${nuevoEstado}`
        ]
      );
    }

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const confirmOrderPaymentInDb = async (
  idPedido: number,
  idUsuarioActor: number,
  actorName: string,
  options?: {
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
    emailDestino?: string;
  }
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const currentRes = await client.query<{
      estado: string;
      total: string;
      email_cliente: string | null;
      id_usuario_cliente: number | null;
    }>(
      `SELECT estado, total, email_cliente, id_usuario_cliente FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;
    const total = Number(currentRes.rows[0].total);
    let targetEmail = options?.emailDestino?.trim() || currentRes.rows[0].email_cliente || null;

    if (!targetEmail && currentRes.rows[0].id_usuario_cliente) {
      const userEmailRes = await client.query<{ email: string | null }>(
        `SELECT email FROM public.usuario WHERE id_usuario = $1 LIMIT 1;`,
        [currentRes.rows[0].id_usuario_cliente]
      );
      targetEmail = userEmailRes.rows[0]?.email || null;
    }

    await client.query(
      `
      UPDATE public.pedido
      SET
        estado = 'ENTREGADO',
        pago_confirmado = TRUE,
        pago_confirmado_por = $2,
        fecha_pago_confirmado = CURRENT_TIMESTAMP,
        email_cliente = COALESCE($5, email_cliente),
        evidencia_foto = COALESCE($3, evidencia_foto),
        evidencia_nombre = COALESCE($4, evidencia_nombre)
      WHERE id_pedido = $1;
      `,
      [
        idPedido,
        actorName,
        options?.evidenciaFoto || null,
        options?.evidenciaNombre || null,
        targetEmail
      ]
    );

    const serieNumero = `B001-${String(idPedido).padStart(6, "0")}`;
    await client.query(
      `
      INSERT INTO public.comprobante (
        id_pedido,
        serie_numero,
        monto_total,
        enviado_correo,
        correo_destino,
        fecha_envio_correo,
        reenvios_correo
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        CASE WHEN $4 THEN CURRENT_TIMESTAMP ELSE NULL END,
        CASE WHEN $4 THEN 1 ELSE 0 END
      )
      ON CONFLICT (id_pedido) DO UPDATE SET
        enviado_correo = CASE WHEN $4 THEN TRUE ELSE public.comprobante.enviado_correo END,
        correo_destino = COALESCE($5, public.comprobante.correo_destino),
        fecha_envio_correo = CASE WHEN $4 THEN CURRENT_TIMESTAMP ELSE public.comprobante.fecha_envio_correo END,
        reenvios_correo = CASE WHEN $4 THEN public.comprobante.reenvios_correo + 1 ELSE public.comprobante.reenvios_correo END;
      `,
      [idPedido, serieNumero, total, Boolean(targetEmail), targetEmail]
    );

    if (estadoAnterior !== "ENTREGADO") {
      const defaultNote = targetEmail
        ? `Entrega y pago confirmados (${serieNumero}) y boleta enviada a ${targetEmail}`
        : `Entrega y pago confirmados (${serieNumero})`;
      await client.query(
        `
        INSERT INTO public.pedido_estado_historial (
          id_pedido,
          id_usuario,
          estado_anterior,
          estado_nuevo,
          nota,
          evidencia_foto,
          evidencia_nombre
        )
        VALUES ($1, $2, $3, 'ENTREGADO', $4, $5, $6);
        `,
        [
          idPedido,
          idUsuarioActor,
          estadoAnterior,
          options?.nota || defaultNote,
          options?.evidenciaFoto || null,
          options?.evidenciaNombre || null
        ]
      );

      // Otorgar puntos de fidelización al cliente y bono al padrino si es su primer pedido entregado
      const idClienteUsuario = currentRes.rows[0].id_usuario_cliente;
      if (idClienteUsuario) {
        const earnedPoints = Math.max(1, Math.floor(total / 10));
        await client.query(
          `UPDATE public.usuario SET puntos_acumulados = COALESCE(puntos_acumulados, 0) + $2 WHERE id_usuario = $1;`,
          [idClienteUsuario, earnedPoints]
        );

        const deliveredCountRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM public.pedido WHERE id_usuario_cliente = $1 AND estado = 'ENTREGADO';`,
          [idClienteUsuario]
        );
        if ((deliveredCountRes.rows[0]?.cnt ?? 0) === 1) {
          const refRes = await client.query<{ referido_por_id: number | null }>(
            `SELECT referido_por_id FROM public.usuario WHERE id_usuario = $1 LIMIT 1;`,
            [idClienteUsuario]
          );
          const referrerId = refRes.rows[0]?.referido_por_id;
          if (referrerId) {
            await client.query(
              `UPDATE public.usuario SET puntos_acumulados = COALESCE(puntos_acumulados, 0) + 10 WHERE id_usuario = $1;`,
              [referrerId]
            );
          }
        }
      }
    }

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const dispatchReceiptEmailInDb = async (
  idPedido: number,
  idUsuarioActor: number,
  actorName: string,
  emailDestino: string
): Promise<OrderRecord | null> => {
  return await confirmOrderPaymentInDb(idPedido, idUsuarioActor, actorName, {
    nota: `Boleta enviada al correo ${emailDestino}`,
    emailDestino
  });
};

export const reportFailedDeliveryInDb = async (
  idPedido: number,
  idUsuarioActor: number,
  data: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }
): Promise<OrderRecord | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const currentRes = await client.query<{ estado: string }>(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 FOR UPDATE;`,
      [idPedido]
    );

    if (!currentRes.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const estadoAnterior = currentRes.rows[0].estado;

    await client.query(
      `
      UPDATE public.pedido
      SET
        estado = 'NO_ENTREGADO',
        pago_confirmado = FALSE,
        motivo_no_entrega = $2,
        detalle_no_entrega = $3,
        evidencia_foto = $4,
        evidencia_nombre = $5
      WHERE id_pedido = $1;
      `,
      [
        idPedido,
        data.motivo,
        data.detalle,
        data.evidenciaFoto || null,
        data.evidenciaNombre || null
      ]
    );

    // Un pedido no entregado/rechazado no debe tener comprobante emitido
    await client.query(
      `DELETE FROM public.comprobante WHERE id_pedido = $1;`,
      [idPedido]
    );

    if (estadoAnterior !== "NO_ENTREGADO") {
      await client.query(
        `
        INSERT INTO public.pedido_estado_historial (
          id_pedido,
          id_usuario,
          estado_anterior,
          estado_nuevo,
          nota,
          evidencia_foto,
          evidencia_nombre
        )
        VALUES ($1, $2, $3, 'NO_ENTREGADO', $4, $5, $6);
        `,
        [
          idPedido,
          idUsuarioActor,
          estadoAnterior,
          `No entregado (${data.motivo}): ${data.detalle}`,
          data.evidenciaFoto || null,
          data.evidenciaNombre || null
        ]
      );
    }

    await client.query("COMMIT");
    return await findOrderById(idPedido);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};
