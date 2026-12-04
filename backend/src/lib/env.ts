import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT || 4000),
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  cloudinary: { cloud: process.env.CLOUDINARY_CLOUD_NAME || '', key: process.env.CLOUDINARY_API_KEY || '', secret: process.env.CLOUDINARY_API_SECRET || '' },
  resend: { key: process.env.RESEND_API_KEY || '', from: process.env.RESEND_FROM || 'PG Manager <onboarding@resend.dev>' },
  razorpay: { keyId: process.env.RAZORPAY_KEY_ID || '', keySecret: process.env.RAZORPAY_KEY_SECRET || '', webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '' },
  whatsapp: { phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || '', token: process.env.WHATSAPP_API_TOKEN || '' },
};

export const integrations = {
  cloudinary: () => !!(env.cloudinary.cloud && env.cloudinary.key && env.cloudinary.secret),
  resend: () => !!env.resend.key,
  razorpay: () => !!(env.razorpay.keyId && env.razorpay.keySecret),
  whatsapp: () => !!(env.whatsapp.phoneId && env.whatsapp.token),
};

if (!env.jwtAccessSecret || env.jwtAccessSecret.length < 32) {
  throw new Error('JWT_ACCESS_SECRET is missing or too short. Run `npm run dev` once to auto-generate backend/.env.');
}
