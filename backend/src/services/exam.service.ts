import { withTransaction } from "../database/transaction";
import { HttpError } from "../errors/http-error";
import { findCurrentAgreement, insertTranscript } from "../repositories/document.repository";
import {
    findMappingById,
    findMappingsOfAgreement,
    saveExamDecision,
    saveExamResult
} from "../repositories/exam-mapping.repository";
import type { AuthUser } from "../types/user";
import {
    parseDecision,
    parseExamResults,
    parseJsonField
} from "../validation/application.validation";
import { requireApplication } from "./application.service";
import { requirePdf, withSavedFile } from "./file.service";

// The transcript and the results are sent together, so the lecturer can always
// compare the grades with the document. The first time the student enters all
// the exams, the next times only the rejected ones.
export async function submitTranscript(
    applicationId: number,
    file: Express.Multer.File | undefined,
    body: { results?: unknown },
    user: AuthUser
): Promise<void> {
    const content = requirePdf(file);
    const results = parseExamResults(parseJsonField(body.results, "results"));

    await withSavedFile(content, (fileName) =>
        withTransaction(async (client) => {
            const application = await requireApplication(client, applicationId, user);
            if (application.status !== "Under exam recognition") {
                throw new HttpError(409, "The transcript can be uploaded only after the end of the mobility.");
            }

            const agreement = await findCurrentAgreement(client, applicationId);
            const exams = await findMappingsOfAgreement(client, agreement!.la_id);

            if (exams.some((exam) => exam.recognition_status === "Pending")) {
                throw new HttpError(409, "The lecturer is still evaluating the results you sent.");
            }

            // null = never sent
            const expected = exams.filter((exam) => exam.recognition_status !== "Approved");
            if (expected.length === 0) {
                throw new HttpError(409, "All the exams are already approved.");
            }

            // The list must contain exactly the expected exams, once each.
            // A Set does not keep duplicates.
            const received = new Set(results.map((result) => result.mapping_id));
            if (
                results.length !== expected.length ||
                !expected.every((exam) => received.has(exam.mapping_id))
            ) {
                throw new HttpError(400, "Please enter the result of every exam that is not approved yet.");
            }

            await insertTranscript(client, applicationId, fileName);
            for (const result of results) {
                await saveExamResult(client, result);
            }
        })
    );
}

export async function decideExam(
    mappingId: number,
    body: { recognition_status?: unknown; motivation?: unknown },
    user: AuthUser
): Promise<number> {
    const decision = parseDecision(body.recognition_status, body.motivation);

    return withTransaction(async (client) => {
        const found = await findMappingById(client, mappingId);
        if (!found) {
            throw new HttpError(404, "Exam not found.");
        }
        await requireApplication(client, found.application_id, user);

        // Read again after the lock, as for the Learning Agreement.
        const exam = (await findMappingById(client, mappingId))!;
        if (!exam.is_current || exam.recognition_status !== "Pending") {
            throw new HttpError(409, "This exam is not waiting for a decision.");
        }

        await saveExamDecision(client, mappingId, decision.status, decision.motivation);
        return exam.application_id;
    });
}
