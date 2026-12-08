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

const registrationRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: "Demasiados registros desde esta conexión. Intenta nuevamente dentro de una hora."
});

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Demasiados intentos de inicio de sesión. Espera 15 minutos antes de reintentar."
});

router.post("/register", registrationRateLimiter, registerController);
router.post("/login", loginRateLimiter, loginController);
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
