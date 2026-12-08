import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  confirmOrderPaymentController,
  createOrderController,
  getOrderByIdController,
  listOrdersController,
  reportFailedDeliveryController,
  sendReceiptEmailController,
  updateOrderStatusController,
  listMotorizadosController,
  assignMotorizadoController,
  dispatchOrderController
} from "../controllers/order.controller";

const router = Router();

router.get("/", requireAuth, listOrdersController);
router.get("/motorizados", requireAuth, requireRole("ADMINISTRADOR", "RECEPCION"), listMotorizadosController);
router.patch("/:id/motorizado", requireAuth, requireRole("ADMINISTRADOR", "RECEPCION"), assignMotorizadoController);
router.patch("/:id/dispatch", requireAuth, requireRole("ADMINISTRADOR", "RECEPCION"), dispatchOrderController);
router.get("/:id", requireAuth, getOrderByIdController);

// El checkout web solo admite cuentas de cliente autenticadas.
router.post("/", requireAuth, requireRole("CLIENTE"), createOrderController);

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("ADMINISTRADOR", "RECEPCION", "COCINA", "MOTORIZADO"),
  updateOrderStatusController
);

router.post(
  "/:id/confirm-payment",
  requireAuth,
  requireRole("MOTORIZADO", "ADMINISTRADOR"),
  confirmOrderPaymentController
);

router.post(
  "/:id/send-receipt-email",
  requireAuth,
  requireRole("CLIENTE", "RECEPCION", "ADMINISTRADOR"),
  sendReceiptEmailController
);

router.post(
  "/:id/report-failed",
  requireAuth,
  requireRole("MOTORIZADO", "ADMINISTRADOR"),
  reportFailedDeliveryController
);

export default router;
