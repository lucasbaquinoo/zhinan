// Texto vindo da fonte ou do destino é não confiável (SEC-010).
const ANSI_SEQUENCE = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\)?|[@-_])/g;
const CONTROL_OR_BIDI = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩]/g;

export function sanitizeText(value) {
  return String(value).replace(ANSI_SEQUENCE, '').replace(CONTROL_OR_BIDI, '');
}

// Em HTTP(S) o userinfo inteiro pode ser um token; em SSH o usuário é necessário.
export function redactCredentials(value) {
  return String(value)
    .replace(/\b(https?:\/\/)[^/\s'"]*@/gi, '$1')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^/\s'"@:]*):[^/\s'"]*@/gi, '$1@');
}
