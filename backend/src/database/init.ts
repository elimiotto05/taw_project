import { readFile } from "node:fs/promises";
import path from "node:path";

import { pool } from "./pool";
import { seedDatabase } from "./seed";
import { DATABASE_FILES_DIR } from "../config/files";

// Prepares the database before the server starts accepting requests.
// If the database is empty we create the tables and insert the test data.
// If the tables are already there we leave everything as it is.
export async function initDatabase(): Promise<void> {
    // A transaction must use always the same connection, so we take one
    // client from the pool instead of calling pool.query() directly.
    const client = await pool.connect();

    try {
        // to_regclass returns NULL when the table does not exist.
        const existing = await client.query(
            "SELECT to_regclass('public.users') IS NOT NULL AS ready"
        );

        if (existing.rows[0].ready) {
            // The database of our old Flask project has the same table names
            // but misses this column, so we stop with a clear message.
            const column = await client.query(
                `SELECT 1 FROM information_schema.columns
                 WHERE table_name = 'learning_agreement'
                   AND column_name = 'modification_description'`
            );

            if (column.rowCount === 0) {
                throw new Error(
                    "This database uses the old schema. Please set DB_NAME to a new, empty database."
                );
            }

            console.log("Database already initialised: existing data kept.");
            return;
        }

        const schema = await readFile(
            path.join(DATABASE_FILES_DIR, "schema.sql"),
            "utf-8"
        );

        // Everything is in one transaction: if something fails, ROLLBACK
        // leaves the database empty and not half filled.
        await client.query("BEGIN");
        await client.query(schema);
        await seedDatabase(client);
        await client.query("COMMIT");

        console.log("Database created and test data inserted.");
    } catch (error) {
        // Outside a transaction ROLLBACK does nothing (only a warning).
        await client.query("ROLLBACK");
        throw error;
    } finally {
        // Give the connection back to the pool in any case.
        client.release();
    }
}
