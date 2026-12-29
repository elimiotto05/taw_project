export type UserRole = "Student" | "Coordinator" | "Staff";

// The part of the token that the services need to know who is asking.
export type AuthUser = {
    id: number;
    role: UserRole;
};
