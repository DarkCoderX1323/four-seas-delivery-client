import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware";
import {
  createIncidentController,
  createOpsEventController,
  getOpsOverviewController,
  postOpsHealthCheckController,
  runBackupController,
  runRestoreTestController,
  updateIncidentController
} from "../controllers/ops.controller";

const router = Router();

router.use(requireAuth, requireRole("ADMINISTRADOR"));

router.get("/overview", getOpsOverviewController);
router.post("/health-check", postOpsHealthCheckController);
router.post("/events", createOpsEventController);
router.post("/incidents", createIncidentController);
router.patch("/incidents/:id", updateIncidentController);
router.post("/backups/snapshot", runBackupController);
router.post("/backups/restore-test", runRestoreTestController);

export default router;
