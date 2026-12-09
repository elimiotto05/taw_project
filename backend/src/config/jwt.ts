import "dotenv/config";

// check if the JWT_SECRET environment variable is set, and throw an error if it's not
const secret = process.env.JWT_SECRET;

if (!secret) {
    throw new Error("JWT_SECRET is missing from the environment variables.");
}

// export the JWT secret for use in other parts of the application
export const JWT_SECRET: string = secret;

// JWT tokens will be valid for one hour.
export const JWT_EXPIRES_IN_SECONDS = 60 * 60;