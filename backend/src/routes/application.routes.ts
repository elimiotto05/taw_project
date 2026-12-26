import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware";
import { findApplicationById, findApplicationsForUser } from "../repositories/application.repository";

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
router.get("/:id", authenticateToken, async (req, res) => {

    if(!req.auth) {
        res.status(401).json({message:"Authentication required."});
        return;
    }

    // req.params values are always text, and the largest INT in PostgreSQL is 2147483647.
    const applicationId = Number(req.params.id);
    if (!Number.isInteger(applicationId) || applicationId < 1 || applicationId > 2147483647) {
        res.status(400).json({message:"The application id is not valid."});
        return;
    }

    try{
        const application = await findApplicationById(applicationId, req.auth.id, req.auth.role);

        // We answer 404 also when the application belongs to someone else,
        // so nobody can discover which ids exist by trying different numbers.
        if (!application) {
            res.status(404).json({message:"Application not found."});
            return;
        }

        res.status(200).json({application});
    } catch (error){
        console.error("Error retrieving application:", error);
        res.status(500).json({message:"Unable to retrieve the application."});
    }
});

export default router;
