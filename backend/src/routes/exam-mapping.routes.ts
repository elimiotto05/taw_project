import { Router } from "express";

import { authenticateToken } from "../middleware/auth.middleware";
import { authorizeRoles } from "../middleware/authorization.middleware";
import { getApplication } from "../services/application.service";
import { decideExam } from "../services/exam.service";
import { parseId } from "../validation/application.validation";

const router = Router();

// The referent lecturer approves or rejects the result of one exam.
router.patch("/:id", authenticateToken, authorizeRoles("Coordinator"), async (req, res) => {
    const applicationId = await decideExam(parseId(req.params.id), req.body ?? {}, req.auth!);
    res.status(200).json({ application: await getApplication(applicationId, req.auth!) });
});

export default router;
