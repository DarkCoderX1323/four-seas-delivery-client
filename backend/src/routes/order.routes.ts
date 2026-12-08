import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  confirmOrderPaymentController,
  createOrderController,
  getOrderByIdController,
  listOrdersController,
  reportFailedDeliveryController,
  sendReceiptEmailController,
  updateOrderStatusController
} from "../controllers/order.controller";

const router = Router();

router.get("/", requireAuth, listOrdersController);
router.get("/:id", requireAuth, getOrderByIdController);
router.post("/", requireAuth, createOrderController);

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("ADMINISTRADOR", "RECEPCION", "COCINA", "MOTORIZADO"),
  updateOrderStatusController
);

router.post(
  "/:id/confirm-payment",
  requireAuth,
  requireRole("MOTORIZADO", "ADMINISTRADOR", "CLIENTE"),
  confirmOrderPaymentController
);

router.post(
  "/:id/send-receipt-email",
  requireAuth,
  sendReceiptEmailController
);

router.post(
  "/:id/report-failed",
  requireAuth,
  requireRole("MOTORIZADO", "ADMINISTRADOR"),
  reportFailedDeliveryController
);

export default router;
