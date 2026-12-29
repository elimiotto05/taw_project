import type { PoolClient } from "pg";

import type { ExamResultInput } from "../validation/application.validation";

export type ExamMapping = {
    mapping_id: number;
    la_id: number;
    recognition_status: "Pending" | "Approved" | "Rejected" | null;
};

export async function findMappingsOfAgreement(
    client: PoolClient,
    laId: number
): Promise<ExamMapping[]> {
    const result = await client.query<ExamMapping>(
        `SELECT mapping_id, la_id, recognition_status
         FROM exam_mapping WHERE la_id = $1 ORDER BY mapping_id`,
        [laId]
    );
    return result.rows;
}

// Finds an exam together with the application it belongs to.
export async function findMappingById(client: PoolClient, mappingId: number) {
    const result = await client.query<
        ExamMapping & { application_id: number; is_current: boolean }
    >(
        `SELECT em.mapping_id, em.la_id, em.recognition_status, d.application_id, d.is_current
         FROM exam_mapping em
         JOIN document d ON d.document_id = em.la_id
         WHERE em.mapping_id = $1`,
        [mappingId]
    );
    return result.rows[0];
}

// The student enters a result: it waits for the lecturer, and the data of a
// previous rejection is removed.
export async function saveExamResult(client: PoolClient, result: ExamResultInput): Promise<void> {
    await client.query(
        `UPDATE exam_mapping
         SET grade = $1, exam_date = $2, recognition_status = 'Pending',
             recognition_decision_date = NULL, recognition_motivation = NULL
         WHERE mapping_id = $3`,
        [result.grade, result.exam_date, result.mapping_id]
    );
}

export async function saveExamDecision(
    client: PoolClient,
    mappingId: number,
    status: "Approved" | "Rejected",
    motivation: string | null
): Promise<void> {
    await client.query(
        `UPDATE exam_mapping
         SET recognition_status = $1, recognition_motivation = $2, recognition_decision_date = NOW()
         WHERE mapping_id = $3`,
        [status, motivation, mappingId]
    );
}
