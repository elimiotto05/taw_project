import { Request, Response, NextFunction} from "express";
type UserRole = "Student" | "Coordinator" | "Staff";

export function authorizeRoles(...allowedRoles: UserRole[]) {
    return (req: Request, res: Response, next: NextFunction): void => {
        // The user must be authenticated first.
        if (!req.auth) {
            res.status(401).json({
                message: "Authentication required."
            });
            return;
        }

        // check wether user role is allowed
        if(!allowedRoles.includes(req.auth.role)) {
            res.status(403).json({
                message: "You do not have permission to access this resource."
            });
            return;
        }

        // the user is authorized
        next();
    };
}