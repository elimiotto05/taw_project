import type { PoolClient } from "pg";

import { pool } from "./pool";

// Runs some queries as a single operation: if everything works we COMMIT,
// if anything throws an error we ROLLBACK and the database does not change.
//
// "work" is a function received as a parameter (a callback). <T> is a generic
// type: the result has the same type that "work" returns.
export async function withTransaction<T>(
    work: (client: PoolClient) => Promise<T>
): Promise<T> {
    // All the queries of a transaction must use the same connection.
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}
