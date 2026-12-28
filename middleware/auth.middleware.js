// middlewares/auth.middleware.js
import axios from 'axios';
import crypto from 'crypto';

export const authenticateRole = (allowedRoles = []) => {
  return async (req, res, next) => {
    try {
      const token = req.headers.authorization?.split(' ')[1];  
      if (!token) return res.status(401).json({ message: 'No token provided' });

       const response = await axios.get(`${process.env.AUTH_SERVICE_URL}/verify-token`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      const user = response.data.user;  
      if (!allowedRoles.includes(user.role)) {
        return res.status(403).json({ message: 'Access denied: insufficient role' });
      }

      req.user = user;  
      next();
    } catch (error) {
      return res.status(401).json({ message: 'Unauthorized', error: error.response?.data || error.message });
    }
  };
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
