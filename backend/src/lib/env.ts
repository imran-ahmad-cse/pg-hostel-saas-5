import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT || 4000),
  isProd: process.env.NODE_ENV === 'production',
  origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
};

if (!env.jwtAccessSecret || env.jwtAccessSecret.length < 32) {
  throw new Error('JWT_ACCESS_SECRET is missing or too short. Run `npm run dev` once to auto-generate backend/.env.');
}
