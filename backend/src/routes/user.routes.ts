
import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { createRateLimiter } from "../middleware/rateLimit.middleware";
import {
  listUsers,
  getUserById,
  createUserController
} from "../controllers/user.controller";

const router = Router();

const staffCreationRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Demasiadas altas de personal. Espera unos minutos antes de reintentar."
});

router.get("/", requireAuth, requireRole("ADMINISTRADOR"), listUsers);
router.get("/:id", requireAuth, requireRole("ADMINISTRADOR"), getUserById);
router.post("/", requireAuth, requireRole("ADMINISTRADOR"), staffCreationRateLimiter, createUserController);

export default router;
