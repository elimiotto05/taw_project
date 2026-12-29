import { withTransaction } from "../database/transaction";
import { HttpError } from "../errors/http-error";
import { updateApplicationStatus } from "../repositories/application.repository";
import {
    attachFileToDraft,
    findAgreementById,
    findCurrentAgreement,
    insertAgreement,
    restoreApprovedAgreement,
    saveAgreementDecision
} from "../repositories/document.repository";
import type { AuthUser } from "../types/user";
import {
    parseDecision,
    parseExamMappings,
    parseJsonField,
    parseText
} from "../validation/application.validation";
import { requireApplication } from "./application.service";
import { requirePdf, withSavedFile } from "./file.service";

// The same endpoint is used in three moments:
//   1. first upload: the draft receives its file;
//   2. after a rejection: new version with new mappings;
//   3. during mobility: a modification, which also needs a description.
export async function submitAgreement(
    applicationId: number,
    file: Express.Multer.File | undefined,
    body: { exam_mappings?: unknown; modification_description?: unknown },
    user: AuthUser
): Promise<void> {
    const content = requirePdf(file);

    await withSavedFile(content, (fileName) =>
        withTransaction(async (client) => {
            const application = await requireApplication(client, applicationId, user);
            const current = await findCurrentAgreement(client, applicationId);

            // 1. First upload
            if (application.status === "Created") {
                await attachFileToDraft(client, current!.la_id, fileName);
                await updateApplicationStatus(client, applicationId, "Waiting for Learning Agreement approval");
                return;
            }

            const afterRejection =
                application.status === "Waiting for Learning Agreement approval" &&
                current?.status === "Rejected";
            const duringMobility =
                application.status === "Mobility in progress" && current?.status === "Approved";

            if (!afterRejection && !duringMobility) {
                throw new HttpError(409, "A new Learning Agreement cannot be uploaded in this phase.");
            }

            // 2. and 3. New version. The old one stays in the history.
            await insertAgreement(client, applicationId, {
                fileName,
                status: "Pending",
                description: duringMobility
                    ? parseText(body.modification_description, "description of the modification", 500)
                    : null,
                mappings: parseExamMappings(parseJsonField(body.exam_mappings, "exam_mappings"))
            });
        })
    );
}

export async function decideAgreement(
    laId: number,
    body: { status?: unknown; motivation?: unknown },
    user: AuthUser
): Promise<number> {
    const decision = parseDecision(body.status, body.motivation);

    return withTransaction(async (client) => {
        const found = await findAgreementById(client, laId);
        if (!found) {
            throw new HttpError(404, "Learning Agreement not found.");
        }

        // This also checks that the lecturer is the referent of the application.
        await requireApplication(client, found.application_id, user);

        // We read it again after locking the application, because another
        // request could have changed it while we were waiting.
        const agreement = (await findAgreementById(client, laId))!;
        if (!agreement.is_current || agreement.status !== "Pending") {
            throw new HttpError(409, "This Learning Agreement is not waiting for a decision.");
        }

        await saveAgreementDecision(client, laId, decision.status, decision.motivation);
        if (decision.status === "Rejected") {
            await restoreApprovedAgreement(client, agreement);
        }
        return agreement.application_id;
    });
}
