
import { Router } from "express";

import { authenticateToken } from "../middleware/auth.middleware";
import { findAllCoordinators } from "../repositories/coordinator.repository";

const router = Router();

// Retrieve the list of academic coordinators.
router.get("/", authenticateToken, async (req, res) => {
    try {
        const coordinators = await findAllCoordinators();

        res.status(200).json({
            coordinators
        });

    } catch (error) {
        console.error("Error retrieving coordinators:", error);

        res.status(500).json({
            message: "Unable to retrieve academic coordinators."
        });
    }
});

export default router;
