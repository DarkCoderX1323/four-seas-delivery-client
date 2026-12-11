import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { createRateLimiter } from "../middleware/rateLimit.middleware";
import {
  clientsAnalyticsController,
  getProfileController,
  loginController,
  pingSessionController,
  registerController,
  updateProfileController
} from "../controllers/auth.controller";

const router = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 60,
  message: "Demasiados intentos en poco tiempo. Espera unos minutos antes de reintentar."
});

router.post("/register", authRateLimiter, registerController);
router.post("/login", authRateLimiter, loginController);
router.get("/me", requireAuth, getProfileController);
router.patch("/profile", requireAuth, updateProfileController);
router.post("/ping", requireAuth, pingSessionController);
router.get(
  "/clients-analytics",
  requireAuth,
  requireRole("ADMINISTRADOR"),
  clientsAnalyticsController
);

export default router;
