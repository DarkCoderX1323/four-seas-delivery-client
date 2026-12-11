import pool from "../config/database";

export type VisitStage = "CARTA" | "CARRITO" | "CHECKOUT" | "COMPRADO";

export interface HeartbeatInput {
  sessionId: string;
  idUsuario?: number | null;
  nombreVisitante: string;
  rol: string;
  etapaActual: VisitStage;
  itemsCarrito: number;
  montoCarrito: number;
  distrito?: string;
}

export interface FunnelEventInput {
  sessionId: string;
  idUsuario?: number | null;
  tipoEvento: string;
  detalle?: string;
  distrito?: string;
  monto?: number;
}

export interface LiveSessionRecord {
  sessionId: string;
  idUsuario: string | null;
  nombreVisitante: string;
  rol: string;
  etapaActual: VisitStage;
  itemsCarrito: number;
  montoCarrito: number;
  distrito: string | null;
  ultimaActividad: string;
}

export interface FunnelAnalyticsPayload {
  liveNow: {
    totalConnected: number;
    visitorsCount: number;
    clientsCount: number;
    staffCount: number;
    withCartCount: number;
    inCheckoutCount: number;
    activeCartValue: number;
    sessions: LiveSessionRecord[];
  };
  funnel24h: {
    visits: number;
    addedToCart: number;
    startedCheckout: number;
    completedOrders: number;
    conversionRate: number;
    cartDropRate: number;
    checkoutDropRate: number;
  };
  frictionReasons: Array<{
    tipoEvento: string;
    total: number;
    ultimoDetalle: string | null;
    ultimaVez: string;
  }>;
  retention: {
    neverOrderedCount: number;
    inactive7dCount: number;
    dormantBuyers14dCount: number;
    vipBuyersCount: number;
    promoUsesTotal: number;
    recoveredRevenueTotal: number;
  };
}

export const upsertVisitSession = async (input: HeartbeatInput): Promise<void> => {
  await pool.query(
    `
    INSERT INTO public.sesion_visita (
      session_id,
      id_usuario,
      nombre_visitante,
      rol,
      etapa_actual,
      items_carrito,
      monto_carrito,
      distrito,
      ultima_actividad
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
    ON CONFLICT (session_id) DO UPDATE SET
      id_usuario = COALESCE(EXCLUDED.id_usuario, public.sesion_visita.id_usuario),
      nombre_visitante = EXCLUDED.nombre_visitante,
      rol = EXCLUDED.rol,
      etapa_actual = EXCLUDED.etapa_actual,
      items_carrito = EXCLUDED.items_carrito,
      monto_carrito = EXCLUDED.monto_carrito,
      distrito = COALESCE(EXCLUDED.distrito, public.sesion_visita.distrito),
      ultima_actividad = CURRENT_TIMESTAMP;
    `,
    [
      input.sessionId,
      input.idUsuario ?? null,
      input.nombreVisitante.slice(0, 120),
      input.rol.slice(0, 30),
      input.etapaActual,
      Math.max(0, Math.floor(input.itemsCarrito)),
      Math.max(0, Number(input.montoCarrito.toFixed(2))),
      input.distrito?.slice(0, 100) || null
    ]
  );

  if (input.idUsuario) {
    await pool.query(
      `UPDATE public.usuario SET ultima_actividad = CURRENT_TIMESTAMP WHERE id_usuario = $1;`,
      [input.idUsuario]
    );
  }
};

export const insertFunnelEvent = async (input: FunnelEventInput): Promise<void> => {
  await pool.query(
    `
    INSERT INTO public.evento_embudo (
      session_id,
      id_usuario,
      tipo_evento,
      detalle,
      distrito,
      monto
    )
    VALUES ($1, $2, $3, $4, $5, $6);
    `,
    [
      input.sessionId,
      input.idUsuario ?? null,
      input.tipoEvento.slice(0, 50),
      input.detalle?.slice(0, 400) || null,
      input.distrito?.slice(0, 100) || null,
      input.monto !== undefined ? Number(input.monto.toFixed(2)) : null
    ]
  );
};

export const getFunnelAnalytics = async (): Promise<FunnelAnalyticsPayload> => {
  const liveSessionsRes = await pool.query<LiveSessionRecord>(
    `
    SELECT
      session_id AS "sessionId",
      id_usuario::text AS "idUsuario",
      nombre_visitante AS "nombreVisitante",
      rol,
      etapa_actual AS "etapaActual",
      items_carrito AS "itemsCarrito",
      monto_carrito::float8 AS "montoCarrito",
      distrito,
      ultima_actividad AS "ultimaActividad"
    FROM public.sesion_visita
    WHERE ultima_actividad >= NOW() - INTERVAL '2 minutes'
    ORDER BY
      CASE etapa_actual
        WHEN 'CHECKOUT' THEN 1
        WHEN 'CARRITO' THEN 2
        WHEN 'COMPRADO' THEN 3
        ELSE 4
      END,
      ultima_actividad DESC
    LIMIT 60;
    `
  );

  const sessions = liveSessionsRes.rows;
  const nonStaffSessions = sessions.filter(
    (s) => s.rol === "VISITANTE" || s.rol === "CLIENTE"
  );
  const visitorsCount = nonStaffSessions.filter((s) => s.rol === "VISITANTE").length;
  const clientsCount = nonStaffSessions.filter((s) => s.rol === "CLIENTE").length;
  const staffCount = sessions.length - nonStaffSessions.length;
  const withCartCount = nonStaffSessions.filter(
    (s) => s.etapaActual === "CARRITO" || s.etapaActual === "CHECKOUT" || s.itemsCarrito > 0
  ).length;
  const inCheckoutCount = nonStaffSessions.filter((s) => s.etapaActual === "CHECKOUT").length;
  const activeCartValue = Number(
    nonStaffSessions.reduce((sum, s) => sum + (Number(s.montoCarrito) || 0), 0).toFixed(2)
  );

  const funnelRes = await pool.query<{
    visits: number;
    addedToCart: number;
    startedCheckout: number;
    completedOrders: number;
  }>(`
    SELECT
      GREATEST(
        COUNT(DISTINCT session_id) FILTER (WHERE tipo_evento = 'VISITA_CARTA'),
        (SELECT COUNT(DISTINCT session_id) FROM public.sesion_visita WHERE ultima_actividad >= NOW() - INTERVAL '24 hours' AND rol IN ('VISITANTE', 'CLIENTE'))
      )::int AS visits,
      COUNT(DISTINCT session_id) FILTER (WHERE tipo_evento = 'AGREGO_CARRITO')::int AS "addedToCart",
      COUNT(DISTINCT session_id) FILTER (WHERE tipo_evento = 'ABRIO_CHECKOUT')::int AS "startedCheckout",
      GREATEST(
        COUNT(DISTINCT session_id) FILTER (WHERE tipo_evento = 'COMPRA_EXITOSA'),
        (SELECT COUNT(*)::int FROM public.pedido WHERE fecha_hora >= NOW() - INTERVAL '24 hours' AND estado <> 'CANCELADO')
      )::int AS "completedOrders"
    FROM public.evento_embudo
    WHERE fecha_hora >= NOW() - INTERVAL '24 hours';
  `);

  const f = funnelRes.rows[0] || {
    visits: 0,
    addedToCart: 0,
    startedCheckout: 0,
    completedOrders: 0
  };
  const baseVisits = Math.max(f.visits, f.addedToCart, f.startedCheckout, f.completedOrders);
  const conversionRate =
    baseVisits > 0 ? Number(((f.completedOrders / baseVisits) * 100).toFixed(1)) : 0;
  const cartDropRate =
    f.addedToCart > 0
      ? Number(
          (
            (Math.max(0, f.addedToCart - f.startedCheckout) / f.addedToCart) *
            100
          ).toFixed(1)
        )
      : 0;
  const checkoutDropRate =
    f.startedCheckout > 0
      ? Number(
          (
            (Math.max(0, f.startedCheckout - f.completedOrders) / f.startedCheckout) *
            100
          ).toFixed(1)
        )
      : 0;

  const frictionRes = await pool.query<{
    tipoEvento: string;
    total: number;
    ultimoDetalle: string | null;
    ultimaVez: string;
  }>(`
    SELECT
      tipo_evento AS "tipoEvento",
      COUNT(*)::int AS total,
      (ARRAY_AGG(detalle ORDER BY fecha_hora DESC))[1] AS "ultimoDetalle",
      MAX(fecha_hora) AS "ultimaVez"
    FROM public.evento_embudo
    WHERE fecha_hora >= NOW() - INTERVAL '7 days'
      AND (tipo_evento LIKE 'FRICCION_%' OR tipo_evento = 'ABANDONO_CHECKOUT')
    GROUP BY tipo_evento
    ORDER BY total DESC;
  `);

  const retentionRes = await pool.query<{
    neverOrderedCount: number;
    inactive7dCount: number;
    dormantBuyers14dCount: number;
    vipBuyersCount: number;
  }>(`
    WITH per_client AS (
      SELECT
        u.id_usuario,
        u.fecha_registro,
        COALESCE(u.ultima_actividad, u.ultimo_acceso, u.fecha_registro) AS last_seen,
        COUNT(p.id_pedido)::int AS total_orders,
        MAX(p.fecha_hora) AS last_order_at
      FROM public.usuario u
      LEFT JOIN public.pedido p ON p.id_usuario_cliente = u.id_usuario AND p.estado <> 'CANCELADO'
      WHERE u.rol = 'CLIENTE'
      GROUP BY u.id_usuario, u.fecha_registro, u.ultima_actividad, u.ultimo_acceso
    )
    SELECT
      COUNT(*) FILTER (WHERE total_orders = 0)::int AS "neverOrderedCount",
      COUNT(*) FILTER (WHERE total_orders = 0 AND last_seen < NOW() - INTERVAL '1 day')::int AS "inactive7dCount",
      COUNT(*) FILTER (WHERE total_orders > 0 AND last_order_at < NOW() - INTERVAL '14 days')::int AS "dormantBuyers14dCount",
      COUNT(*) FILTER (WHERE total_orders >= 3)::int AS "vipBuyersCount"
    FROM per_client;
  `);

  const promoStatsRes = await pool.query<{
    promoUsesTotal: number;
    recoveredRevenueTotal: number;
  }>(`
    SELECT
      COALESCE(SUM(usos), 0)::int AS "promoUsesTotal",
      COALESCE(SUM(ingresos_recuperados), 0)::float8 AS "recoveredRevenueTotal"
    FROM public.promocion;
  `);

  const r = retentionRes.rows[0] || {
    neverOrderedCount: 0,
    inactive7dCount: 0,
    dormantBuyers14dCount: 0,
    vipBuyersCount: 0
  };
  const pStats = promoStatsRes.rows[0] || {
    promoUsesTotal: 0,
    recoveredRevenueTotal: 0
  };

  return {
    liveNow: {
      totalConnected: sessions.length,
      visitorsCount,
      clientsCount,
      staffCount,
      withCartCount,
      inCheckoutCount,
      activeCartValue,
      sessions
    },
    funnel24h: {
      visits: baseVisits,
      addedToCart: f.addedToCart,
      startedCheckout: f.startedCheckout,
      completedOrders: f.completedOrders,
      conversionRate,
      cartDropRate,
      checkoutDropRate
    },
    frictionReasons: frictionRes.rows,
    retention: {
      ...r,
      ...pStats
    }
  };
};
