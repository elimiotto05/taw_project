// When a request reaches a route protected by this middleware:
// 1. It looks for a JWT in the Authorization header.
// 2. It verifies the token's signature.
// 3. It checks that the token has not expired.
// 4. If valid, it allows the request to continue.
// 5. If invalid or missing, it rejects the request.

import { expressjwt } from "express-jwt";
import { JWT_SECRET } from "../config/jwt";

// expressjwt creates middleware that checks incoming JWTs
export const authenticateToken = expressjwt({
    //secret uses the same private secret that we used to sign the token during login 
    secret: JWT_SECRET,
    // algorithms specifies the algorithm used to sign the token
    algorithms: ["HS256"]
});