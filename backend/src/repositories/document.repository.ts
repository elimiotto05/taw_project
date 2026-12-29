import type { PoolClient } from "pg";

import { pool } from "../database/pool";
import type { ExamMappingInput } from "../validation/application.validation";
import type { AuthUser } from "../types/user";
import { visibilityCondition } from "./application.repository";

export type LearningAgreement = {
    la_id: number;
    application_id: number;
    version_number: number;
    is_current: boolean;
    status: "Draft" | "Pending" | "Approved" | "Rejected";
};

// The functions that receive "client" are used inside a transaction.

export async function findCurrentAgreement(
    client: PoolClient,
    applicationId: number
): Promise<LearningAgreement | undefined> {
    const result = await client.query<LearningAgreement>(
        `SELECT la.la_id, d.application_id, d.version_number, d.is_current, la.status
         FROM learning_agreement la
         JOIN document d ON d.document_id = la.la_id
         WHERE d.application_id = $1 AND d.is_current`,
        [applicationId]
    );
    return result.rows[0];
}

export async function findAgreementById(
    client: PoolClient,
    laId: number
): Promise<LearningAgreement | undefined> {
    const result = await client.query<LearningAgreement>(
        `SELECT la.la_id, d.application_id, d.version_number, d.is_current, la.status
         FROM learning_agreement la
         JOIN document d ON d.document_id = la.la_id
         WHERE la.la_id = $1`,
        [laId]
    );
    return result.rows[0];
}

// Creates a new version of a document and makes it the current one.
async function insertCurrentDocument(
    client: PoolClient,
    table: "learning_agreement" | "transcript_of_records",
    applicationId: number,
    fileName: string | null
): Promise<number> {
    // The two tables call their key in a different way. These names are
    // written by us and never come from the user, so there is no risk of
    // SQL injection (table names cannot be passed as $1).
    const key = table === "learning_agreement" ? "la_id" : "tof_id";

    await client.query(
        `UPDATE document SET is_current = FALSE
         WHERE application_id = $1 AND is_current
           AND document_id IN (SELECT ${key} FROM ${table})`,
        [applicationId]
    );

    const result = await client.query(
        `INSERT INTO document (application_id, file_path, uploaded_at, version_number, is_current)
         SELECT $1::int, $2::text, NOW(), COALESCE(MAX(d.version_number), 0) + 1, TRUE
         FROM document d
         JOIN ${table} t ON t.${key} = d.document_id
         WHERE d.application_id = $1::int
         RETURNING document_id`,
        [applicationId, fileName]
    );
    return result.rows[0].document_id;
}

export async function insertAgreement(
    client: PoolClient,
    applicationId: number,
    data: {
        fileName: string | null;
        status: "Draft" | "Pending";
        description: string | null;
        mappings: ExamMappingInput[];
    }
): Promise<number> {
    const laId = await insertCurrentDocument(client, "learning_agreement", applicationId, data.fileName);
    await client.query(
        "INSERT INTO learning_agreement (la_id, status, modification_description) VALUES ($1, $2, $3)",
        [laId, data.status, data.description]
    );
    await insertMappings(client, laId, data.mappings);
    return laId;
}

export async function insertMappings(
    client: PoolClient,
    laId: number,
    mappings: ExamMappingInput[]
): Promise<void> {
    for (const exam of mappings) {
        await client.query(
            `INSERT INTO exam_mapping
                (la_id, foreign_course_code, foreign_course_title, foreign_course_credits,
                 cafoscari_course_code, cafoscari_course_title, cafoscari_course_credits)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
                laId,
                exam.foreign_course_code,
                exam.foreign_course_title,
                exam.foreign_course_credits,
                exam.cafoscari_course_code,
                exam.cafoscari_course_title,
                exam.cafoscari_course_credits
            ]
        );
    }
}

export async function deleteMappings(client: PoolClient, laId: number): Promise<void> {
    await client.query("DELETE FROM exam_mapping WHERE la_id = $1", [laId]);
}

// The first upload: the draft created with the application receives its file.
export async function attachFileToDraft(
    client: PoolClient,
    laId: number,
    fileName: string
): Promise<void> {
    await client.query(
        "UPDATE document SET file_path = $1, uploaded_at = NOW() WHERE document_id = $2",
        [fileName, laId]
    );
    await client.query("UPDATE learning_agreement SET status = 'Pending' WHERE la_id = $1", [laId]);
}

export async function saveAgreementDecision(
    client: PoolClient,
    laId: number,
    status: "Approved" | "Rejected",
    motivation: string | null
): Promise<void> {
    await client.query(
        `UPDATE learning_agreement
         SET status = $1, rejection_motivation = $2, decision_date = CURRENT_DATE
         WHERE la_id = $3`,
        [status, motivation, laId]
    );
}

// After a rejected modification, the last approved version is current again.
// Its exam mappings come back with it, because they are linked to the version.
// If no version was ever approved (first phase) nothing changes.
export async function restoreApprovedAgreement(
    client: PoolClient,
    rejected: LearningAgreement
): Promise<void> {
    const previous = await client.query(
        `SELECT la.la_id
         FROM learning_agreement la
         JOIN document d ON d.document_id = la.la_id
         WHERE d.application_id = $1 AND la.status = 'Approved'
         ORDER BY d.version_number DESC
         LIMIT 1`,
        [rejected.application_id]
    );

    if (previous.rows.length === 0) {
        return;
    }

    await client.query("UPDATE document SET is_current = FALSE WHERE document_id = $1", [rejected.la_id]);
    await client.query("UPDATE document SET is_current = TRUE WHERE document_id = $1", [previous.rows[0].la_id]);
}

export async function insertTranscript(
    client: PoolClient,
    applicationId: number,
    fileName: string
): Promise<number> {
    const id = await insertCurrentDocument(client, "transcript_of_records", applicationId, fileName);
    await client.query("INSERT INTO transcript_of_records (tof_id) VALUES ($1)", [id]);
    return id;
}

// Used for the download. The visibility condition is the same as for the
// applications: who cannot see an application cannot see its files either.
export async function findDocumentForUser(documentId: number, user: AuthUser) {
    const result = await pool.query(
        `SELECT d.file_path, d.version_number, la.la_id IS NOT NULL AS is_agreement
         FROM document d
         JOIN mobility_application ma ON ma.application_id = d.application_id
         LEFT JOIN learning_agreement la ON la.la_id = d.document_id
         WHERE ${visibilityCondition(user.role)}
           AND d.document_id = $2
           AND d.file_path IS NOT NULL`,
        [user.id, documentId]
    );
    return result.rows[0];
}
