import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createZoneController,
  deleteZoneController,
  listZonesController,
  resetZonesController,
  updateStoreSettingsController,
  updateZoneController
} from "../controllers/zone.controller";

const router = Router();

router.get("/", listZonesController);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createZoneController);
router.post("/reset", requireAuth, requireRole("ADMINISTRADOR"), resetZonesController);
router.patch("/settings", requireAuth, requireRole("ADMINISTRADOR"), updateStoreSettingsController);
router.patch("/:id", requireAuth, requireRole("ADMINISTRADOR"), updateZoneController);
router.delete("/:id", requireAuth, requireRole("ADMINISTRADOR"), deleteZoneController);

export default router;
