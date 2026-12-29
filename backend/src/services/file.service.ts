import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { UPLOADS_DIR } from "../config/files";
import { HttpError } from "../errors/http-error";

// Checks the uploaded file. We only accept PDF documents.
export function requirePdf(file: Express.Multer.File | undefined): Buffer {
    if (!file) {
        throw new HttpError(400, "Please select a PDF file.");
    }

    // The extension and the type declared by the browser can be false, so we
    // look at the content: every PDF starts with the characters "%PDF-".
    if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
        throw new HttpError(400, "The file must be a PDF.");
    }

    return file.buffer;
}

// Saves the file on the disk, then runs "work" with its name. If "work" fails
// (for example the database refuses the operation) the file is deleted.
export async function withSavedFile<T>(
    content: Buffer,
    work: (fileName: string) => Promise<T>
): Promise<T> {
    // We never use the name chosen by the user: two files could have the same
    // name, and a name like "../../app.js" could write outside the folder.
    const fileName = `${randomUUID()}.pdf`;
    const fullPath = path.join(UPLOADS_DIR, fileName);

    await mkdir(UPLOADS_DIR, { recursive: true });
    await writeFile(fullPath, content);

    try {
        return await work(fileName);
    } catch (error) {
        await unlink(fullPath);
        throw error;
    }
}
