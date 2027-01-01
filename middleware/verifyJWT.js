import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ObjectId } from 'mongodb';
import connectDB from '../config/db.js';
const authBaseUrl =
    process.env.AUTH_BASE_URL || process.env.FRONTEND_URL;
const jwks = authBaseUrl
    ? createRemoteJWKSet(
        new URL('/api/auth/jwks', authBaseUrl)
    )
    : null;
export default function verifyJWT(allowedRoles = []) {
    return async (req, res, next) => {
        try {
            let userId = null;
            const authorization =
                req.headers.authorization || '';
            const token = authorization.startsWith('Bearer ')
                ? authorization.slice(7)
                : null;
            if (token && jwks) {
                const { payload } = await jwtVerify(
                    token,
                    jwks,
                    {
                        issuer: authBaseUrl,
                        audience: authBaseUrl,
                    }
                );
                userId = payload.sub || payload.id;
            } else if (req.headers.cookie && authBaseUrl) {
                const sessionResponse = await fetch(
                    `${authBaseUrl}/api/auth/get-session`,
                    {
                        headers: {
                            cookie: req.headers.cookie,
                        },
                    }
                );
                const session = await sessionResponse.json();
                if (sessionResponse.ok && session?.user) {
                    userId = session.user.id;
                }
            }
            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message:
                        'Please sign in with a valid session or Bearer token.',
                });
            }
            const db = await connectDB();
            const clauses = [
                { id: userId },
                { _id: userId },
            ];
            if (ObjectId.isValid(userId)) {
                clauses.push({
                    _id: new ObjectId(userId),
                });
            }
            const user = await db.collection('user').findOne({
                $or: clauses,
            });
            if (!user) {
                return res.status(401).json({
                    success: false,
                    message: 'User account not found.',
                });
            }
            if (user.isActive === false) {
                return res.status(403).json({
                    success: false,
                    message: 'Your account is inactive.',
                });
            }
            if (
                allowedRoles.length &&
                !allowedRoles.includes(user.role)
            ) {
                return res.status(403).json({
                    success: false,
                    message:
                        'You do not have permission to access this resource.',
                });
            }
            req.user = {
                id: user.id || user._id.toString(),
                name: user.name,
                email: user.email,
                role: user.role,
            };
            next();
        } catch (error) {
            console.error(
                'Authentication verification failed:',
                error.message
            );
            return res.status(401).json({
                success: false,
                message: 'Invalid or expired authentication.',
            });
        }
    };
}