import {Router} from "express";
import { pool } from "../database/pool";
import { authenticateToken } from "../middleware/auth.middleware";
import { authorizeRoles } from "../middleware/authorization.middleware";

const router = Router();

// test endpoint to check if the server is running
router.get("/hello", (req, res) => {
    res.json({ status: "Hello from backend" });
});

// Test PostgreSQL connection
router.get("/db-test", async (req, res) => {
    console.log("DB-TEST ROUTE REACHED");

    try {
        const result = await pool.query(
            "SELECT current_database() AS database_name, NOW() AS current_time"
        );

        res.json({
            message: "Database connection successful!",
            database: result.rows[0].database_name,
            databaseTime: result.rows[0].current_time
        });
    } catch (error) {
        console.error("Database connection failed:", error);

        res.status(500).json({
            message: "Database connection failed. Check the backend terminal."
        });
    }
});

console.log("Health routes loaded: /hello and /db-test");

// Test endpoint protected by JWT authentication
router.get("/protected", authenticateToken, (req, res) => {
    res.json({
        message: "You accessed a protected route successfully!"
    });
});

// Test endpoint accessible only to Overseas Staff.
router.get(
    "/staff-only",
    authenticateToken,
    authorizeRoles("Staff"),
    (req, res) => {
        res.json({
            message: "Access granted to Overseas Staff."
        });
    }
);

export default router;