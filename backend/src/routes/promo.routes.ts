import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createPromoController,
  listPromosController,
  togglePromoController,
  validatePromoController
} from "../controllers/promo.controller";

const router = Router();

router.get("/", listPromosController);
router.get("/validate/:code", validatePromoController);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createPromoController);
router.patch("/:id", requireAuth, requireRole("ADMINISTRADOR"), togglePromoController);

export default router;
