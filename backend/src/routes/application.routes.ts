import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware";
import { findApplicationsForUser } from "../repositories/application.repository";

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
        console.error("Error retrieving appliations:", error);
        res.status(500).json({message:"Unable to retrieve applications."});
    }
});

export default router;