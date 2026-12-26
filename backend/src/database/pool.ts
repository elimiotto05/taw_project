import dotenv from "dotenv";
import {Pool, types} from "pg";

// load settings from .env file
dotenv.config();

console.log("Database environment check:", {
    host: Boolean(process.env.DB_HOST),
    port: Boolean(process.env.DB_PORT),
    database: Boolean(process.env.DB_NAME),
    user: Boolean(process.env.DB_USER),
    password: Boolean(process.env.DB_PASSWORD)
});

// By default pg converts a DATE into a JavaScript Date with an hour and a time
// zone, and in the JSON 2026-09-01 could become 2026-08-31T22:00:00Z.
// 1082 is the PostgreSQL code of the DATE type: we keep it as plain text.
types.setTypeParser(1082, (value) => value);

// create a new pool instance with the database connection settings
export const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
});

// report unexpected database connection errors
pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL error", error);
});