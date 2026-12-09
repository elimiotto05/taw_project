
import jwt from "jsonwebtoken";

import { findUserByEmail } from "../repositories/auth.repository";
import { verifyPassword } from "./password.service";
import {
    JWT_SECRET,
    JWT_EXPIRES_IN_SECONDS
} from "../config/jwt";

export async function login(
    email: string,
    password: string
) {
    // Find the account using its email address.
    const user = await findUserByEmail(email);

    // Reject accounts that do not exist or have no recognised role.
    if (!user || !user.role) {
        return null;
    }

    // Check the entered password against the stored password hash.
    const passwordIsValid = await verifyPassword(
        password,
        user.password
    );

    if (!passwordIsValid) {
        return null;
    }

    // Create a JWT containing the user's identity and role.
    const token = jwt.sign(
        {
            id: user.user_id,
            firstName: user.first_name,
            lastName: user.last_name,
            role: user.role
        },
        JWT_SECRET,
        {
            expiresIn: JWT_EXPIRES_IN_SECONDS
        }
    );

    // Return the token and public user information.
    return {
        token,
        user: {
            id: user.user_id,
            firstName: user.first_name,
            lastName: user.last_name,
            email: user.email,
            role: user.role
        }
    };
}
