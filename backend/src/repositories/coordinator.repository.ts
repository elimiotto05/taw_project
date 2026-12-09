
import { pool } from "../database/pool";

// Describe the information returned for each coordinator.
export type AcademicCoordinator = {
    coordinator_id: number;
    first_name: string;
    last_name: string;
    department: string;
};

// Retrieve all academic coordinators.
export async function findAllCoordinators(): Promise<AcademicCoordinator[]> {
    const result = await pool.query<AcademicCoordinator>(
        `
        SELECT
            a.coordinator_id,
            u.first_name,
            u.last_name,
            a.department
        FROM academic_coordinator a
        JOIN users u
            ON u.user_id = a.coordinator_id
        ORDER BY
            a.department ASC,
            u.last_name ASC,
            u.first_name ASC
        `
    );

    return result.rows;
}
