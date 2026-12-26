import path from "node:path";

// Folder with the files that are part of the source code (schema, sample PDF).
// __dirname is src/config in development and dist/config after the build,
// so in both cases two levels up we find the backend folder.
export const DATABASE_FILES_DIR = path.join(__dirname, "..", "..", "database");

// Folder where the uploaded documents are stored.
// With Docker it is a volume, so the files survive when the container is recreated.
export const UPLOADS_DIR =
    process.env.UPLOADS_DIR || path.join(__dirname, "..", "..", "uploads");
