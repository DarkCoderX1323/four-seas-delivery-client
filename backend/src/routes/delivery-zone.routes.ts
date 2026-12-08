import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createDeliveryZoneController,
  deleteDeliveryZoneController,
  listDeliveryZonesController,
  updateDeliveryZoneController
} from "../controllers/delivery-zone.controller";

const router = Router();

router.get("/", listDeliveryZonesController);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createDeliveryZoneController);
router.patch("/:id", requireAuth, requireRole("ADMINISTRADOR"), updateDeliveryZoneController);
router.delete("/:id", requireAuth, requireRole("ADMINISTRADOR"), deleteDeliveryZoneController);

export default router;
