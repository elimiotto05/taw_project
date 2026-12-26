
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

//it takes the password entered by the user, 
// recreates its hash using the same settings as the original Flask application
function derivePasswordHash(
    password: string,
    salt: string
): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        scrypt(
            password,
            salt,
            64,
            {
                N: 32768,
                r: 8,
                p: 1,
                maxmem: 64 * 1024 * 1024
            },
            (error, derivedKey) => {
                if (error) {
                    reject(error);
                } else {
                    resolve(derivedKey);
                }
            }
        );
    });
}

// Creates the text to store in the database for a new password.
// The salt is random, so two users with the same password have different hashes.
export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(8).toString("hex");
    const hash = await derivePasswordHash(password, salt);

    return `scrypt:32768:8:1$${salt}$${hash.toString("hex")}`;
}

// compares the result securely with the hash stored in PostgreSQL
export async function verifyPassword(
    password: string,
    storedHash: string
): Promise<boolean> {
    const parts = storedHash.split("$");

    if (
        parts.length !== 3 ||
        parts[0] !== "scrypt:32768:8:1" ||
        !/^[0-9a-f]{128}$/i.test(parts[2])
    ) {
        return false;
    }

    try {
        const salt = parts[1];
        const expectedHash = Buffer.from(parts[2], "hex");

        const actualHash = await derivePasswordHash(password, salt);

        return timingSafeEqual(actualHash, expectedHash);
    } catch {
        return false;
    }
}
