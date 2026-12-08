import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createProductController,
  listProducts,
  listAllProductsForStaff,
  updateProductController
} from "../controllers/product.controller";

const router = Router();

router.get("/", listProducts);
router.get("/admin", requireAuth, requireRole("ADMINISTRADOR", "RECEPCION", "COCINA"), listAllProductsForStaff);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), createProductController);
router.patch(
  "/:id",
  requireAuth,
  requireRole("ADMINISTRADOR", "RECEPCION", "COCINA"),
  updateProductController
);

export default router;
