
import { pool } from "../database/pool";

// Describe the information returned for each institution.
export type HostInstitution = {
    institution_id: number;
    name: string;
    country: string;
    city: string;
};

// Retrieve all institutions that students can currently select.
export async function findActiveInstitutions(): Promise<HostInstitution[]> {
    const result = await pool.query<HostInstitution>(
        `
        SELECT
            institution_id,
            name,
            country,
            city
        FROM host_institution
        WHERE active = TRUE
        ORDER BY country ASC, city ASC, name ASC
        `
    );

    return result.rows;
}
