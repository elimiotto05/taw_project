import dotenv from "dotenv";
import {Pool} from "pg";

// load settings from .env file
dotenv.config();

console.log("Database environment check:", {
    host: Boolean(process.env.DB_HOST),
    port: Boolean(process.env.DB_PORT),
    database: Boolean(process.env.DB_NAME),
    user: Boolean(process.env.DB_USER),
    password: Boolean(process.env.DB_PASSWORD)
});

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