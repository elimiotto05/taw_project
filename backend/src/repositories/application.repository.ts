import { pool } from "../database/pool";

import type { PoolClient } from "pg";
import type { ApplicationInput } from "../validation/application.validation";
import type { AuthUser, UserRole } from "../types/user";

// Columns shared by the list and by the detail of an application.
// The table "users" is joined twice (student and coordinator), so we rename
// the columns with AS. In a JavaScript object two properties cannot have the
// same name: without AS the second first_name would replace the first one.
const APPLICATION_QUERY = `
    SELECT
        ma.application_id,

        ma.student_id,
        s.first_name AS student_first_name,
        s.last_name AS student_last_name,

        ma.coordinator_id,
        c.first_name AS coordinator_first_name,
        c.last_name AS coordinator_last_name,

        h.institution_id,
        h.name AS institution_name,
        h.city AS institution_city,
        h.country AS institution_country,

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

// Returns the condition that limits what each role can see.
// It uses $1 for the user id, so $1 must be the first parameter of the query.
export function visibilityCondition(role: UserRole): string {
    switch (role) {
        case "Student":
            // A student only sees their own applications.
            return "ma.student_id = $1";
        case "Coordinator":
            // A lecturer only sees the applications where they are the referent.
            return "ma.coordinator_id = $1";
        case "Staff":
            // The Overseas Office sees everything. The condition is always
            // true, but it still uses $1 so all the roles have the same parameters.
            return "$1::int IS NOT NULL";
    }
}

export async function findApplicationsForUser(
    userId: number,
    role: UserRole
) {
    const result = await pool.query(
        `${APPLICATION_QUERY}
         WHERE ${visibilityCondition(role)}
         ORDER BY ma.created_at DESC, ma.application_id DESC`,
        [userId]
    );

    return result.rows;
}

// Retrieves one application with its documents and exam mappings.
// Returns null both when it does not exist and when the user cannot see it.
export async function findApplicationById(
    applicationId: number,
    userId: number,
    role: UserRole
) {
    const application = await pool.query(
        `${APPLICATION_QUERY}
         WHERE ${visibilityCondition(role)} AND ma.application_id = $2`,
        [userId, applicationId]
    );

    if (application.rows.length === 0) {
        return null;
    }

    // These three queries do not depend on each other, so we start them
    // together and wait for all of them with Promise.all.
    const [agreements, mappings, transcripts] = await Promise.all([
        pool.query(
            `SELECT la.la_id, d.version_number, d.is_current, d.uploaded_at,
                    d.file_path IS NOT NULL AS has_file,
                    la.status, la.decision_date, la.rejection_motivation,
                    la.modification_description
             FROM learning_agreement la
             JOIN document d ON d.document_id = la.la_id
             WHERE d.application_id = $1
             ORDER BY d.version_number DESC`,
            [applicationId]
        ),
        pool.query(
            `SELECT em.*
             FROM exam_mapping em
             JOIN document d ON d.document_id = em.la_id
             WHERE d.application_id = $1
             ORDER BY em.mapping_id`,
            [applicationId]
        ),
        pool.query(
            `SELECT t.tof_id, d.version_number, d.is_current, d.uploaded_at
             FROM transcript_of_records t
             JOIN document d ON d.document_id = t.tof_id
             WHERE d.application_id = $1
             ORDER BY d.version_number DESC`,
            [applicationId]
        )
    ]);

    return {
        ...application.rows[0],
        // Every version of the Learning Agreement has its own exam mappings.
        learning_agreements: agreements.rows.map((agreement) => ({
            ...agreement,
            exam_mappings: mappings.rows.filter(
                (mapping) => mapping.la_id === agreement.la_id
            )
        })),
        transcripts: transcripts.rows
    };
}

export type LockedApplication = {
    application_id: number;
    status: string;
};

// Used at the beginning of every change. FOR UPDATE locks the row until the
// end of the transaction: if two requests arrive together (for example two
// quick clicks on the same button) the second one waits and then sees the
// new status, so the same operation cannot be done twice.
export async function lockApplication(
    client: PoolClient,
    applicationId: number,
    user: AuthUser
): Promise<LockedApplication | undefined> {
    const result = await client.query<LockedApplication>(
        `SELECT ma.application_id, ma.status
         FROM mobility_application ma
         WHERE ${visibilityCondition(user.role)} AND ma.application_id = $2
         FOR UPDATE`,
        [user.id, applicationId]
    );
    return result.rows[0];
}

export async function insertApplication(
    client: PoolClient,
    studentId: number,
    data: ApplicationInput
): Promise<number> {
    const result = await client.query(
        `INSERT INTO mobility_application
            (student_id, coordinator_id, institution_id, academic_year,
             expected_period, notes, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'Created', NOW())
         RETURNING application_id`,
        [
            studentId,
            data.coordinator_id,
            data.institution_id,
            data.academic_year,
            data.expected_period,
            data.notes
        ]
    );
    return result.rows[0].application_id;
}

export async function updateApplicationDetails(
    client: PoolClient,
    applicationId: number,
    data: ApplicationInput
): Promise<void> {
    await client.query(
        `UPDATE mobility_application
         SET coordinator_id = $1, institution_id = $2, academic_year = $3,
             expected_period = $4, notes = $5
         WHERE application_id = $6`,
        [
            data.coordinator_id,
            data.institution_id,
            data.academic_year,
            data.expected_period,
            data.notes,
            applicationId
        ]
    );
}

// COALESCE keeps the old date when the new one is not given (null).
export async function updateApplicationStatus(
    client: PoolClient,
    applicationId: number,
    status: string,
    arrivalDate: string | null = null,
    departureDate: string | null = null
): Promise<void> {
    await client.query(
        `UPDATE mobility_application
         SET status = $1,
             arrival_date = COALESCE($2::date, arrival_date),
             departure_date = COALESCE($3::date, departure_date)
         WHERE application_id = $4`,
        [status, arrivalDate, departureDate, applicationId]
    );
}

// Deletes the application and, before it, everything that refers to it.
export async function deleteApplicationRows(
    client: PoolClient,
    applicationId: number
): Promise<void> {
    const documents = "SELECT document_id FROM document WHERE application_id = $1";
    await client.query(`DELETE FROM exam_mapping WHERE la_id IN (${documents})`, [applicationId]);
    await client.query(`DELETE FROM learning_agreement WHERE la_id IN (${documents})`, [applicationId]);
    await client.query("DELETE FROM document WHERE application_id = $1", [applicationId]);
    await client.query("DELETE FROM mobility_application WHERE application_id = $1", [applicationId]);
}
