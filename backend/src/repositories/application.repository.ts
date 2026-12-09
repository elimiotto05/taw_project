import { pool } from "../database/pool";

type UserRole = "Student" | "Coordinator" | "Staff";

export async function findApplicationsForUser(
    userId: number,
    role: UserRole
) {
    let query = `
        SELECT 
            ma.application_id,
            ma.student_id,
            s.first_name,
            s.last_name,

            ma.coordinator_id,
            c.first_name,
            c.last_name,

            h.institution_id,
            h.name,
            h.city,
            h.country,

            ma.academic_year,
            ma.expected_period,
            ma.status,
            ma.notes,
            ma.arrival_date,
            ma.departure_date,
            ma.created_at
        
        FROM mobility_application ma
        JOIN users s ON s.user_id = ma.student_id
        JOIN users c ON c.user_id = ma.coordinator_id
        JOIN host_institution h ON h.institution_id = ma.institution_id
    `;

    const parameters: number[] = [];

    if (role === "Student") {
        // A student only receives applications associated with their own ID
        query += ` WHERE ma.student_id = $1 `;
        parameters.push(userId);
    } else if (role === "Coordinator") {
        query += ` WHERE ma.coordinator_id = $1 `;
        parameters.push(userId);
    } else {
        throw new Error("Invalid role for application retrieval.");
    }

    //For Staff, neither condition is added. Therefore, the query returns all applications

    query += " ORDER BY ma.created_at DESC ";
    const result = await pool.query(query, parameters);

    return result.rows;
}