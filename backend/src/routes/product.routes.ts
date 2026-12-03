import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createProductController,
  listProducts,
  updateProductController
} from "../controllers/product.controller";

const router = Router();

router.get("/", listProducts);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createProductController);
router.patch(
  "/:id",
  requireAuth,
  requireRole("ADMINISTRADOR", "RECEPCION", "COCINA"),
  updateProductController
);

export default router;
