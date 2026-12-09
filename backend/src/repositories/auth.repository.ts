
import { pool } from "../database/pool";

// retrieve user info from database
export type UserForLogin = {
    user_id: number;
    first_name: string;
    last_name: string;
    email: string;
    password: string;
    role: "Student" | "Coordinator" | "Staff" | null;
};

export async function findUserByEmail(
    email: string
): Promise<UserForLogin | undefined> {
    const result = await pool.query<UserForLogin>(
        // $1 is a parameterized value, which helps protect against SQL injection
        `
        SELECT
            u.user_id,
            u.first_name,
            u.last_name,
            u.email,
            u.password,
            CASE
                WHEN s.student_id IS NOT NULL THEN 'Student'
                WHEN ac.coordinator_id IS NOT NULL THEN 'Coordinator'
                WHEN os.staff_id IS NOT NULL THEN 'Staff'
            END AS role
        FROM users u
        LEFT JOIN student s
            ON s.student_id = u.user_id
        LEFT JOIN academic_coordinator ac
            ON ac.coordinator_id = u.user_id
        LEFT JOIN overseas_staff os
            ON os.staff_id = u.user_id
        WHERE LOWER(u.email) = LOWER($1) 
        LIMIT 1
        `,
        [email.trim()]
    );

    return result.rows[0];
}
