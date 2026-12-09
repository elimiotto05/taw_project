
import { Router } from "express";
import { login } from "../services/auth.service";
import { authenticateToken } from "../middleware/auth.middleware";

const router = Router();

router.post("/login", async (req, res) => {
    const { email, password } = req.body ?? {};

    const errors: {
        email?: string;
        password?: string;
    } = {};

    // Check whether the email is missing.
    if (typeof email !== "string" || email.trim() === "") {
        errors.email = "Please enter your email address.";
    } else {
        // Check the email format.
        // / ... /	Marks the beginning and end of the regular expression.
        // ^	The check must start at the beginning of the text.
        // [ ]	Defines a group of characters to check.
        // ^ inside [ ]	Means NOT these characters.
        // \s	Represents whitespace (spaces, tabs, etc.).
        // @	The literal @ character.
        // +	Means one or more occurrences.
        // \.	Represents an actual dot (.).
        // $	The check must reach the end of the text.
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailPattern.test(email.trim())) {
            errors.email = "Please enter a valid email address.";
        }
    }

    // Check whether the password is missing.
    if (typeof password !== "string" || password === "") {
        errors.password = "Please enter your password.";
    }

    // Return all validation errors together.
    if (Object.keys(errors).length > 0) {
        res.status(400).json({
            message: "Please correct the highlighted fields.",
            errors
        });
        return;
    }

    try {
        const result = await login(email, password);

        if (!result) {
            res.status(401).json({
                message: "Email or password is incorrect."
            });
            return;
        }

        res.status(200).json({
            message: "Login successful.",
            token: result.token,
            user: result.user
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            message: "An internal server error occurred."
        });
    }
});

// Return the identity of the currently authenticated user.
router.get("/me", authenticateToken, (req, res) => {
    //authenticateToken checks the JWT first.
    // req.auth contains the information encoded in the verified toke
    // Check that authentication information exists.
    if (!req.auth) {
        res.status(401).json({
            message: "Authentication required."
        });
        return;
    }

    const user = req.auth;

    res.json({
        user: {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role
        }
    });
});

export default router;
