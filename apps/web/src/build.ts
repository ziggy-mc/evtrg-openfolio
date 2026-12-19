declare const __APP_BUILD__: string;
export const appBuild = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev';
