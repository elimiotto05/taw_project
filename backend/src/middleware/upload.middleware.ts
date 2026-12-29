import multer from "multer";

// Files are sent as multipart/form-data, which express.json() cannot read.
// multer reads them and puts the file in req.file and the other fields in
// req.body. "file" is the name of the form field.
//
// memoryStorage keeps the file in memory: we write it on the disk only after
// checking the request, so a refused request does not leave files around.
export const uploadFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 } // at most 5 MB
}).single("file");
