import type { NextConfig } from 'next';

// גישה מהרשת הביתית (טלפון): בפיתוח, Next חוסם משאבים שמבקשים מכתובת שאינה localhost, אלא אם היא מופיעה כאן.
const config: NextConfig = {
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*'],
};

export default config;
