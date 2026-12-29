// Error handling middleware (Express lecture): Express recognises it because
// it has FOUR parameters. It must be registered after all the routes.
// Without it, Express answers to errors with an HTML page, while our API
// must always answer with JSON.

import { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "express-jwt";
import { MulterError } from "multer";

import { HttpError } from "../errors/http-error";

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
    // Thrown by our services, with the status code already decided.
    if (error instanceof HttpError) {
        res.status(error.status).json({ message: error.message });
        return;
    }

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

    // Thrown by multer: file too big, wrong field name...
    if (error instanceof MulterError) {
        const tooBig = error.code === "LIMIT_FILE_SIZE";
        res.status(tooBig ? 413 : 400).json({
            message: tooBig ? "The file can be at most 5 MB." : "The upload is not valid."
        });
        return;
    }

    // Errors of PostgreSQL have a code of five characters.
    switch (error.code) {
        case "P0001": // RAISE EXCEPTION inside one of our triggers
            res.status(409).json({ message: error.message });
            return;
        case "23503": // foreign key: for example a lecturer that does not exist
            res.status(400).json({ message: "The request refers to something that does not exist." });
            return;
        case "23505": // unique index
            if (error.constraint === "one_mobility_in_progress_per_student") {
                res.status(409).json({ message: "You already have another mobility in progress." });
                return;
            }
    }

    // Anything else is unexpected: the details stay in the server log,
    // because they could reveal information about our system.
    console.error("Unexpected error:", error);
    res.status(500).json({ message: "An internal server error occurred." });
}
