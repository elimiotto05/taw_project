
import { Router } from "express";

import { authenticateToken } from "../middleware/auth.middleware";
import { findActiveInstitutions } from "../repositories/institution.repository";

const router = Router();

// Retrieve the list of available host institutions.
router.get("/", authenticateToken, async (req, res) => {
    try {
        const institutions = await findActiveInstitutions();

        res.status(200).json({
            institutions
        });

    } catch (error) {
        console.error("Error retrieving institutions:", error);

        res.status(500).json({
            message: "Unable to retrieve host institutions."
        });
    }
});

export default router;
