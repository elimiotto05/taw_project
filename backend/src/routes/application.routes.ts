import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware";
import { authorizeRoles } from "../middleware/authorization.middleware";
import { uploadFile } from "../middleware/upload.middleware";
import { findApplicationsForUser } from "../repositories/application.repository";
import {
    changeApplicationStatus,
    createApplication,
    deleteApplication,
    getApplication,
    replaceApplication
} from "../services/application.service";
import { submitAgreement } from "../services/agreement.service";
import { submitTranscript } from "../services/exam.service";
import { parseApplication, parseId } from "../validation/application.validation";

const router = Router();

router.get("/", authenticateToken, async (req, res) => {

    // make sure user is authenticated
    if(!req.auth) {
        res.status(401).json({message:"Authentication required."});
        return;
    }

    try{
        const applications = await findApplicationsForUser(req.auth.id, req.auth.role);
        res.status(200).json({applications});
    } catch (error){
        console.error("Error retrieving applications:", error);
        res.status(500).json({message:"Unable to retrieve applications."});
    }
});

// Retrieve one application with its documents and exam mappings.
// From here on there is no try/catch: when an async route fails, Express 5
// passes the error to our error middleware, which chooses the answer.
router.get("/:id", authenticateToken, async (req, res) => {
    const application = await getApplication(parseId(req.params.id), req.auth!);
    res.status(200).json({application});
});

// Create an application with its exam mappings.
// req.auth! : the "!" tells TypeScript that the value exists, because
// authenticateToken has already refused the requests without a valid token.
router.post("/", authenticateToken, authorizeRoles("Student"), async (req, res) => {
    const id = await createApplication(parseApplication(req.body), req.auth!);
    const application = await getApplication(id, req.auth!);

    // 201 = created. The Location header says where the new resource is.
    res.status(201).location(`/api/applications/${id}`).json({application});
});

// Replace the details and the exam mappings, before the first upload.
router.put("/:id", authenticateToken, authorizeRoles("Student"), async (req, res) => {
    const id = parseId(req.params.id);
    await replaceApplication(id, parseApplication(req.body), req.auth!);
    res.status(200).json({application: await getApplication(id, req.auth!)});
});

// Move the application to the next phase. Who can do it depends on the status.
router.patch("/:id", authenticateToken, authorizeRoles("Student", "Staff"), async (req, res) => {
    const id = parseId(req.params.id);
    await changeApplicationStatus(id, req.body ?? {}, req.auth!);
    res.status(200).json({application: await getApplication(id, req.auth!)});
});

router.delete("/:id", authenticateToken, authorizeRoles("Student"), async (req, res) => {
    await deleteApplication(parseId(req.params.id), req.auth!);
    // 204 = done, and there is nothing to send back.
    res.status(204).end();
});

// Upload a Learning Agreement: the first one, a new one after a rejection, or
// a modification during mobility. uploadFile runs after the checks on the
// user, so we do not read files sent by people who cannot upload.
router.post("/:id/learning-agreements", authenticateToken, authorizeRoles("Student"), uploadFile, async (req, res) => {
    const id = parseId(req.params.id);
    await submitAgreement(id, req.file, req.body ?? {}, req.auth!);
    res.status(201).json({application: await getApplication(id, req.auth!)});
});

// Upload the Transcript of Records together with the results of the exams.
router.post("/:id/transcripts", authenticateToken, authorizeRoles("Student"), uploadFile, async (req, res) => {
    const id = parseId(req.params.id);
    await submitTranscript(id, req.file, req.body ?? {}, req.auth!);
    res.status(201).json({application: await getApplication(id, req.auth!)});
});

export default router;
