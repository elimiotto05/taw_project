// Error handling middleware (Express lecture): Express recognises it because
// it has FOUR parameters. It must be registered after all the routes.
// Without it, Express answers to errors with an HTML page, while our API
// must always answer with JSON.

import { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "express-jwt";

// No route matched the URL.
export function notFound(req: Request, res: Response): void {
    res.status(404).json({ message: "This endpoint does not exist." });
}

export function handleErrors(
    error: any,
    req: Request,
    res: Response,
    next: NextFunction
): void {
    // Thrown by express-jwt when the token is missing, changed or expired.
    if (error instanceof UnauthorizedError) {
        res.status(401).json({ message: "Please log in to continue." });
        return;
    }

    // Thrown by express.json() when the body is not valid JSON.
    if (error.type === "entity.parse.failed") {
        res.status(400).json({ message: "The request body is not valid JSON." });
        return;
    }

    // Anything else is unexpected: the details stay in the server log,
    // because they could reveal information about our system.
    console.error("Unexpected error:", error);
    res.status(500).json({ message: "An internal server error occurred." });
}
