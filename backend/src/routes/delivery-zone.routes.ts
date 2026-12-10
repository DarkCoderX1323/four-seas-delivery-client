import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createDeliveryZoneController,
  deleteDeliveryZoneController,
  getDeliveryConfigController,
  listDeliveryZonesController,
  updateDeliveryConfigController,
  updateDeliveryZoneController
} from "../controllers/delivery-zone.controller";

const router = Router();

router.get("/", listDeliveryZonesController);
router.get("/config", getDeliveryConfigController);
router.patch("/config", requireAuth, requireRole("ADMINISTRADOR"), updateDeliveryConfigController);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createDeliveryZoneController);
router.patch("/:id", requireAuth, requireRole("ADMINISTRADOR"), updateDeliveryZoneController);
router.delete("/:id", requireAuth, requireRole("ADMINISTRADOR"), deleteDeliveryZoneController);

export default router;
