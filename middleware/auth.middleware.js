import crypto from 'node:crypto';
import axios from 'axios';

// Asks auth-service who owns this token.
// 401 = the token is bad. 503 = auth-service did not answer, so the token may be fine.
async function verifyToken(req, res) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({ success: false, message: 'No token provided' });
    return null;
  }
  try {
    const { data } = await axios.get(`${process.env.AUTH_SERVICE_URL}/verify-token`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
    });
    return data.user;
  } catch (error) {
    if (error.response?.status === 401) {
      res.status(401).json({ success: false, message: 'Invalid or expired token' });
    } else {
      console.error('auth-service call failed:', error.message);
      res.status(503).json({ success: false, message: 'Sign-in check is unavailable, try again shortly' });
    }
    return null;
  }
}

export const authenticateRole = (allowedRoles = []) => async (req, res, next) => {
  const user = await verifyToken(req, res);
  if (!user) return;
  if (!allowedRoles.includes(user.role)) {
    return res.status(403).json({ success: false, message: 'Access denied: insufficient role' });
  }
  req.user = user;
  next();
};

const isServiceKeyValid = (key) => {
  const expected = process.env.INTERNAL_SERVICE_KEY;
  if (!expected || !key) return false; // no key configured means no service access
  const a = crypto.createHash('sha256').update(String(key)).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
};

/**
 * Lets another service in with the shared key (x-service-key header).
 * Any other caller must have one of the allowed roles.
 */
export const authenticateServiceOrRole = (allowedRoles = []) => {
  const checkRole = authenticateRole(allowedRoles);
  return (req, res, next) =>
    isServiceKeyValid(req.headers['x-service-key']) ? next() : checkRole(req, res, next);
};
