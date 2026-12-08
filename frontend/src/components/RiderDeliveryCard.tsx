import React, { useState } from "react";
import type { Order } from "../context/OrderContext";
import { compressEvidenceImage } from "../utils/imageCompression";

const NON_DELIVERY_REASONS = [
  "Cliente se negó a pagar por tardanza / demora",
  "Cliente rechazó el pedido al llegar",
  "Cliente ausente / No responde llamadas",
  "Dirección incorrecta o zona inaccesible",
  "Problema con el método de pago (sin efectivo / falla Yape)",
  "Otro motivo"
];

interface RiderDeliveryCardProps {
  order: Order;
  riderName: string;
  onStartRoute: (orderId: number) => Promise<void>;
  onConfirmPaidDelivery: (
    orderId: number,
    options: { nota?: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => Promise<void>;
  onReportFailedDelivery: (
    orderId: number,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => Promise<void>;
}

export const RiderDeliveryCard: React.FC<RiderDeliveryCardProps> = ({
  order,
  onStartRoute,
  onConfirmPaidDelivery,
  onReportFailedDelivery
}) => {
  const [activeMode, setActiveMode] = useState<"none" | "confirm" | "fail">("none");

  // Confirmar entrega y pago
  const [confirmNote, setConfirmNote] = useState("");

  // Reportar no entrega
  const [failReason, setFailReason] = useState(NON_DELIVERY_REASONS[0]);
  const [failDetail, setFailDetail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Evidencia fotográfica compartida para el panel activo
  const [evidencePhoto, setEvidencePhoto] = useState<string | undefined>(undefined);
  const [evidenceName, setEvidenceName] = useState<string | undefined>(undefined);
  const [processingImage, setProcessingImage] = useState(false);

  const resetForms = () => {
    setActiveMode("none");
    setConfirmNote("");
    setFailReason(NON_DELIVERY_REASONS[0]);
    setFailDetail("");
    setFormError(null);
    setEvidencePhoto(undefined);
    setEvidenceName(undefined);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setProcessingImage(true);
    try {
      const compressed = await compressEvidenceImage(file);
      setEvidencePhoto(compressed);
      setEvidenceName(file.name);
    } catch {
      setFormError("No se pudo procesar la imagen seleccionada. Prueba con otra foto.");
    } finally {
      setProcessingImage(false);
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await onConfirmPaidDelivery(order.idPedido, {
        nota: confirmNote.trim() || undefined,
        evidenciaFoto: evidencePhoto,
        evidenciaNombre: evidenceName
      });
      resetForms();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "No se pudo confirmar la entrega y el pago.");
    }
  };

  const handleFailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!failDetail.trim()) {
      setFormError("Por favor escribe una breve explicación de por qué no se realizó la entrega.");
      return;
    }
    setFormError(null);
    try {
      await onReportFailedDelivery(order.idPedido, {
        motivo: failReason,
        detalle: failDetail.trim(),
        evidenciaFoto: evidencePhoto,
        evidenciaNombre: evidenceName
      });
      resetForms();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "No se pudo registrar la incidencia.");
    }
  };

  return (
    <div className="rider-card">
      <div className="rider-card-top">
        <span className="rider-order-id">Orden #{order.idPedido}</span>
        <span className={`badge-state state-${order.estado.toLowerCase()}`}>
          {order.estado === "LISTO_PARA_ENTREGA" ? "🥡 Listo en Local" : "🛵 En tu moto"}
        </span>
      </div>

      <div className="rider-delivery-target">
        <h4>📍 Dirección de Entrega:</h4>
        <p className="target-address">{order.cliente.direccion}</p>
        {order.cliente.referencia && (
          <p className="target-ref">Ref: {order.cliente.referencia}</p>
        )}
        <span className="target-zone">{order.cliente.distrito}</span>
      </div>

      <div className="rider-contact-row">
        <span>
          Cliente: <strong>{order.cliente.nombre}</strong>
        </span>
        <a href={`tel:${order.cliente.telefono}`} className="call-client-btn">
          📞 Llamar ({order.cliente.telefono})
        </a>
      </div>

      <div className="rider-payment-box">
        <span>Monto a cobrar al entregar:</span>
        <strong>
          S/ {order.total.toFixed(2)} ({order.metodoPago})
        </strong>
      </div>

      <div className="rider-actions">
        {order.estado === "LISTO_PARA_ENTREGA" ? (
          <button
            type="button"
            className="btn-action-primary"
            onClick={() => onStartRoute(order.idPedido)}
          >
            🚀 Iniciar Ruta de Entrega
          </button>
        ) : activeMode === "none" ? (
          <div className="rider-dual-actions">
            <button
              type="button"
              className="btn-action-success"
              onClick={() => {
                resetForms();
                setActiveMode("confirm");
              }}
            >
              ✅ Confirmar Entrega y Pago
            </button>
            <button
              type="button"
              className="btn-action-incident"
              onClick={() => {
                resetForms();
                setActiveMode("fail");
              }}
            >
              ⚠️ No se pudo entregar
            </button>
          </div>
        ) : activeMode === "confirm" ? (
          <form className="rider-inline-panel panel-confirm" onSubmit={handleConfirmSubmit}>
            <div className="panel-title-row">
              <strong>💵 Confirmar Cobro Recibido</strong>
              <span className="panel-amount-pill">S/ {order.total.toFixed(2)}</span>
            </div>
            <p className="panel-helper-text">
              Al confirmar, el ingreso de <strong>S/ {order.total.toFixed(2)} ({order.metodoPago})</strong> se registrará oficialmente en sistema y caja.
            </p>

            <div className="input-group">
              <label htmlFor={`confirm_note_${order.idPedido}`}>Nota de entrega (opcional)</label>
              <input
                id={`confirm_note_${order.idPedido}`}
                type="text"
                placeholder="Ej. Entregado en mano, pago Yape verificado"
                value={confirmNote}
                onChange={(e) => setConfirmNote(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label htmlFor={`confirm_ev_${order.idPedido}`}>
                Adjuntar evidencia de pago/entrega (opcional)
              </label>
              <input
                id={`confirm_ev_${order.idPedido}`}
                type="file"
                accept="image/*"
                onChange={handleImageChange}
              />
            </div>

            {evidencePhoto && (
              <div className="evidence-preview-box">
                <img src={evidencePhoto} alt="Evidencia adjunta" />
                <button
                  type="button"
                  className="remove-evidence-btn"
                  onClick={() => {
                    setEvidencePhoto(undefined);
                    setEvidenceName(undefined);
                  }}
                >
                  ✕ Quitar foto
                </button>
              </div>
            )}

            {formError && <div className="alert alert-error">{formError}</div>}

            <div className="rider-inline-actions">
              <button
                type="submit"
                disabled={processingImage}
                className="btn-action-success"
              >
                {processingImage ? "Procesando foto..." : "✅ Registrar Pago y Entrega"}
              </button>
              <button type="button" className="btn-inline-cancel" onClick={resetForms}>
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <form className="rider-inline-panel panel-fail" onSubmit={handleFailSubmit}>
            <div className="panel-title-row">
              <strong>⚠️ Reportar Pedido No Entregado</strong>
              <span className="panel-zero-pill">S/ 0.00 ingreso</span>
            </div>
            <p className="panel-helper-text">
              Este pedido se marcará como <strong>NO ENTREGADO</strong> y <strong>no sumará</strong> en ventas ni en el arqueo de caja.
            </p>

            <div className="input-group">
              <label htmlFor={`fail_reason_${order.idPedido}`}>Motivo *</label>
              <select
                id={`fail_reason_${order.idPedido}`}
                value={failReason}
                onChange={(e) => setFailReason(e.target.value)}
              >
                {NON_DELIVERY_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label htmlFor={`fail_detail_${order.idPedido}`}>
                Detalle / Explicación de lo ocurrido *
              </label>
              <textarea
                id={`fail_detail_${order.idPedido}`}
                rows={2}
                required
                placeholder="Ej. El cliente indicó que por la tardanza ya no recibiría ni pagaría el pedido."
                value={failDetail}
                onChange={(e) => setFailDetail(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label htmlFor={`fail_ev_${order.idPedido}`}>
                Adjuntar foto de evidencia (puerta, chat, comprobante, etc.)
              </label>
              <input
                id={`fail_ev_${order.idPedido}`}
                type="file"
                accept="image/*"
                onChange={handleImageChange}
              />
            </div>

            {evidencePhoto && (
              <div className="evidence-preview-box">
                <img src={evidencePhoto} alt="Evidencia de no entrega" />
                <button
                  type="button"
                  className="remove-evidence-btn"
                  onClick={() => {
                    setEvidencePhoto(undefined);
                    setEvidenceName(undefined);
                  }}
                >
                  ✕ Quitar foto
                </button>
              </div>
            )}

            {formError && <div className="alert alert-error">{formError}</div>}

            <div className="rider-inline-actions">
              <button
                type="submit"
                disabled={processingImage}
                className="btn-action-danger-solid"
              >
                {processingImage ? "Procesando foto..." : "🚫 Confirmar No Entrega"}
              </button>
              <button type="button" className="btn-inline-cancel" onClick={resetForms}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
