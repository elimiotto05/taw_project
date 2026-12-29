import { Router } from "express";

import { UPLOADS_DIR } from "../config/files";
import { HttpError } from "../errors/http-error";
import { authenticateToken } from "../middleware/auth.middleware";
import { findDocumentForUser } from "../repositories/document.repository";
import { parseId } from "../validation/application.validation";

const router = Router();

// Download the file of a Learning Agreement or of a Transcript of Records.
// The uploads folder is not public (we do not use express.static), otherwise
// everybody with the link could read the documents of the students.
router.get("/:id", authenticateToken, async (req, res) => {
    const document = await findDocumentForUser(parseId(req.params.id), req.auth!);
    if (!document) {
        throw new HttpError(404, "Document not found.");
    }

    const type = document.is_agreement ? "learning-agreement" : "transcript";
    // With "root" Express refuses paths that go outside the folder.
    res.download(document.file_path, `${type}-v${document.version_number}.pdf`, { root: UPLOADS_DIR });
});

export default router;
