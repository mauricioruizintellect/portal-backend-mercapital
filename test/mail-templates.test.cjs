const { test } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const { mailContent, logoCid, defaultLogo } = require('../dist/mail/content');
const { PostmarkApi } = require('../dist/mail/postmark-api');
const { ResendApi } = require('../dist/mail/resend-api');
const { GoogleWorkspaceApi } = require('../dist/mail/google-workspace-api');

const origin = 'https://portal.example.test';
const credentials = { from: 'sender@example.test', token: 'fixture' };
const recipient = 'recipient@example.test';
const cases = [
  ['invite', 'invite-fixture', 'Activa tu cuenta', 30],
  ['recover', 'recover-fixture', 'Recupera tu contraseña', 30],
  ['otp', '012345', 'Verifica tu acceso', 5],
  ['test', '', 'Prueba de correo', null],
];

test('las cuatro plantillas comparten identidad, valores ficticios y alternativa de texto', () => {
  for (const [kind, value, title, minutes] of cases) {
    const message = mailContent(kind, value, origin, defaultLogo, recipient);
    assert.ok(message.subject.includes(title));
    if (kind === 'invite') {
      assert.match(message.html, /Bienvenido a MERCAPITAL/);
      assert.ok(message.html.includes(recipient));
      assert.match(message.html,/confidencialidad/);
    } else {
      assert.ok(message.html.includes(title));
      assert.match(message.html, /Tu seguridad es importante/);
    }
    assert.match(message.html, /MERCAPITAL Casa de Valores S.A./);
    assert.match(message.text, /MERCAPITAL Casa de Valores S.A./);
    assert.ok(message.html.includes(`cid:${logoCid}`));
    assert.ok(!message.html.includes('{{'));
    assert.equal(message.logo, defaultLogo);
    if (minutes) {
      assert.match(message.html, new RegExp(`${minutes} minutos`));
      assert.match(message.text, new RegExp(`${minutes} minutos`));
      assert.ok(message.html.includes(value));
      assert.ok(message.text.includes(value));
    }
    if (kind === 'invite' || kind === 'recover') {
      const url = `${origin}/auth/${kind}#token=${value}`;
      assert.ok(message.html.includes(`href="${url}"`));
      assert.ok(message.text.includes(url));
    }
  }
});

test('escapa HTML y codifica tokens sin romper el fragmento', () => {
  const injected = '<img src=x onerror="evil">&\'';
  const otp = mailContent('otp', injected, origin);
  assert.ok(!otp.html.includes(injected));
  assert.ok(otp.html.includes('&lt;img src=x onerror=&quot;evil&quot;&gt;&amp;&#39;'));
  const invitation = mailContent('invite', injected, origin);
  assert.ok(invitation.html.includes(encodeURIComponent(injected).replace("'", '&#39;')));
  assert.ok(!invitation.html.includes('onerror="evil"'));
  assert.ok(invitation.text.includes(encodeURIComponent(injected)));
});

test('Postmark, Resend y Google Workspace reciben el mismo HTML, texto e imagen CID', async (t) => {
  const http = [];
  const smtp = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    http.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(url.includes('postmark') ? { ErrorCode: 0 } : { id: 'fixture-message' }));
  });
  t.mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (message) => { smtp.push(message); return { accepted: [recipient], rejected: [] }; },
    close() {},
  }));
  const customLogo = { bytes: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=', 'base64'), type: 'image/png' };
  for (const [kind, value] of cases) {
    const content = mailContent(kind, value, origin, customLogo, recipient);
    await new PostmarkApi().send(credentials, recipient, content.subject, content.text, content);
    await new ResendApi().send(credentials, recipient, content.subject, content.text, content);
    await new GoogleWorkspaceApi().send(credentials, recipient, content.subject, content.text, content);
    const postmark = http.at(-2).body;
    const resend = http.at(-1).body;
    const google = smtp.at(-1);
    assert.equal(postmark.HtmlBody, content.html);
    assert.equal(postmark.TextBody, content.text);
    assert.equal(postmark.TrackOpens, false);
    assert.equal(postmark.TrackLinks, 'None');
    assert.equal(postmark.Attachments[0].ContentID, `cid:${logoCid}`);
    assert.equal(postmark.Attachments[0].Content, customLogo.bytes.toString('base64'));
    assert.equal(resend.html, content.html);
    assert.equal(resend.text, content.text);
    assert.equal(resend.attachments[0].content_id, logoCid);
    assert.equal(resend.attachments[0].content, customLogo.bytes.toString('base64'));
    assert.equal(google.html, content.html);
    assert.equal(google.text, content.text);
    assert.equal(google.attachments[0].cid, logoCid);
    assert.deepEqual(google.attachments[0].content, customLogo.bytes);
  }
});

test('Postmark rechaza la validación si el servidor fuerza seguimiento de aperturas', async (t) => {
  t.mock.method(global, 'fetch', async () => new Response(JSON.stringify({ ID: 1, TrackOpens: true })));
  await assert.rejects(new PostmarkApi().verify('fixture'), /MAIL_UNAVAILABLE/);
});
