-- ==========================================================
-- MIGRACIÓN 005: Configuración de zonas de delivery,
-- umbral de envío gratis, estado de tienda y soporte de motorizado
-- ==========================================================

ALTER TABLE public.zona_delivery
  ADD COLUMN IF NOT EXISTS tiempo_estimado VARCHAR(60) NOT NULL DEFAULT '30 - 45 min',
  ADD COLUMN IF NOT EXISTS pedido_minimo NUMERIC(10,2) NOT NULL DEFAULT 20.00;

CREATE TABLE IF NOT EXISTS public.configuracion_tienda (
  clave VARCHAR(60) PRIMARY KEY,
  valor TEXT NOT NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.configuracion_tienda (clave, valor)
VALUES
  ('free_delivery_threshold', '80'),
  ('is_store_open', 'true'),
  ('closed_reason', 'Cocina en pausa operativa por alta demanda de pedidos. Reanudamos la atención en breve.')
ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.zona_delivery (nombre, tarifa, tiempo_estimado, pedido_minimo, activa)
VALUES
  ('San Borja (Sede Principal)', 4.00, '25 - 35 min', 20.00, TRUE),
  ('Surquillo', 5.00, '25 - 35 min', 25.00, TRUE),
  ('San Isidro', 5.50, '30 - 40 min', 25.00, TRUE),
  ('Miraflores', 5.50, '30 - 45 min', 30.00, TRUE),
  ('Santiago de Surco', 6.00, '35 - 45 min', 30.00, TRUE),
  ('La Victoria', 5.50, '30 - 45 min', 25.00, TRUE),
  ('Lince', 6.00, '35 - 50 min', 30.00, TRUE),
  ('Jesús María', 6.50, '40 - 50 min', 35.00, TRUE),
  ('Magdalena del Mar', 7.00, '40 - 55 min', 35.00, TRUE),
  ('San Miguel', 7.50, '45 - 60 min', 40.00, TRUE)
ON CONFLICT (nombre) DO NOTHING;
