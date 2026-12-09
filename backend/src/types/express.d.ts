import "express";

declare global {
    namespace Express {
        interface Request {
            auth?: {
                id: number;
                firstName: string;
                lastName: string;
                role: "Student" | "Coordinator" | "Staff";
            };
        }
    }
}

export {};