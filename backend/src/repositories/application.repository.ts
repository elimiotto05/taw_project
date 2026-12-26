import { pool } from "../database/pool";

type UserRole = "Student" | "Coordinator" | "Staff";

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
function visibilityCondition(role: UserRole): string {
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
