import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type MailKind = 'invite' | 'recover' | 'otp';
export type ImageType = 'image/png' | 'image/jpeg';
export interface MailLogo {
  bytes: Buffer;
  type: ImageType;
}
export interface HtmlMail {
  html: string;
  logo: MailLogo;
}
export const logoCid = 'mercapital-logo';
const directory = join(__dirname, 'templates');
export const defaultLogo: MailLogo = {
  bytes: readFileSync(join(directory, 'mercapital-logo.png')),
  type: 'image/png',
};
export const logoFilename = (logo: MailLogo) =>
  logo.type === 'image/png' ? 'mercapital-logo.png' : 'mercapital-logo.jpg';

const templates = {
  invite: readFileSync(join(directory, 'invitation.html'), 'utf8'),
  recover: readFileSync(join(directory, 'recovery.html'), 'utf8'),
  otp: readFileSync(join(directory, 'otp.html'), 'utf8'),
  test: readFileSync(join(directory, 'test.html'), 'utf8'),
};
const subjects = {
  invite: 'Activa tu cuenta | MERCAPITAL',
  recover: 'Recupera tu contraseña | MERCAPITAL',
  otp: 'Verifica tu acceso | MERCAPITAL',
  test: 'MERCAPITAL | Prueba de correo',
};
const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => entities[character]!);

export function mailContent(
  kind: MailKind | 'test',
  value: string,
  origin: string,
  logo = defaultLogo,
  recipient = '',
) {
  const expirationMinutes = kind === 'otp' ? '5' : '30';
  const url = origin + '/auth/' + kind + '#token=' + encodeURIComponent(value);
  const variables: Record<string, string> = {
    activationUrl: url,
    recoveryUrl: url,
    otpCode: value,
    expirationMinutes,
    userEmail: recipient,
  };
  // La identidad de autenticación solo dispone de correo, no de un nombre verificado.
  const template = templates[kind].replace(', {{firstName}}', '');
  const html = template.replace(/{{(\w+)}}/g, (_match, name: string) => {
    const variable = variables[name];
    if (variable === undefined) throw new Error('MAIL_TEMPLATE_VARIABLE_INVALID');
    return escapeHtml(variable);
  });
  const bodies = {
    invite: `Bienvenido al Portal de Clientes de MERCAPITAL.${recipient ? ` Tu acceso fue habilitado para ${recipient}.` : ''} Activa tu cuenta y establece tu contraseña:\n${url}\nEl enlace es de un solo uso y vence en ${expirationMinutes} minutos. Si no esperabas esta invitación, ignora este mensaje. Mantén tu enlace en privado.`,
    recover: `Recibimos una solicitud para restablecer tu contraseña. Usa este enlace:\n${url}\nEl enlace es de un solo uso y vence en ${expirationMinutes} minutos. Si no solicitaste el cambio, ignora este mensaje. Mantén tu enlace en privado.`,
    otp: `Tu código de verificación es ${value}. Válido por un máximo de ${expirationMinutes} minutos. Nunca compartas este código. Si no intentaste iniciar sesión, ignora este correo.`,
    test: 'Este mensaje comprueba la configuración del correo del portal MERCAPITAL. Correo recibido correctamente. No requiere ninguna acción.',
  };
  const footer =
    '\n\nMERCAPITAL Casa de Valores S.A.\nPortal de Clientes\nMensaje automático. Por favor, no respondas a este correo.';
  return { subject: subjects[kind], text: bodies[kind] + footer, html, logo };
}
