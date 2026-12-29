// An error that already knows which HTTP status code it needs.
// The services throw it, and the error middleware turns it into JSON.
export class HttpError extends Error {
    constructor(
        public readonly status: number,
        message: string
    ) {
        super(message);
    }
}
