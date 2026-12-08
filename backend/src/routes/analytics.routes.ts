import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import { createRateLimiter } from "../middleware/rateLimit.middleware";
import {
  getFunnelAnalyticsController,
  recordFunnelEventController,
  visitHeartbeatController
} from "../controllers/analytics.controller";

const router = Router();

const telemetryLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: "Límite de eventos por minuto alcanzado"
});

router.post("/heartbeat", telemetryLimiter, visitHeartbeatController);
router.post("/event", telemetryLimiter, recordFunnelEventController);
router.get(
  "/funnel",
  requireAuth,
  requireRole("ADMINISTRADOR"),
  getFunnelAnalyticsController
);

export default router;
