// Two small pages: a front door that says the server is awake, and the form
// where the owner pastes the Garmin key. No scripts, no outside resources.
type Lang = 'nl' | 'en' | 'de' | 'fr'
const words = {
  nl: {
    reach: { open: 'Garmin antwoordt deze server.', refused: 'Garmin weigert deze server nu, wat je sleutel ook is. Je kan al koppelen, maar je gegevens komen pas als Garmin hem weer toelaat. Blijft dit zo, gebruik dan het omwegscript connector/relay/Code.gs uit de code van Puls.', busy: 'Garmin vraagt deze server om even te wachten.' },
    awake: 'De Puls-server is wakker.', stores: 'Hij bewaart niets. Je sleutel zit versleuteld in de koppeling met Claude, nooit op deze server.',
    how: 'Koppelen in Claude', steps: ['Open <a>je connectors in Claude</a>, kies <b>Add</b> en dan <b>Add custom connector</b>.', 'Geef de naam <b>Puls</b> en plak dit adres:', 'Meld je aan als Claude dat vraagt. Er opent een pagina van deze server waar je je Garmin-sleutel plakt.'],
    title: 'Koppel je Garmin', intro: 'Plak je persoonlijke Garmin-sleutel. Deze server test hem meteen bij Garmin en geeft hem daarna versleuteld aan Claude. Niemand kan hem daar lezen, ook Claude niet.',
    make: 'Maak een sleutel bij Garmin Connect', key: 'Garmin-sleutel', go: 'Koppel', later: 'Toch koppelen zonder test',
    refused: 'Garmin aanvaardt deze sleutel niet. Kijk na of je hem volledig kopieerde en of hij niet vervallen is.',
    blocked: 'Garmin geeft deze server nu geen toegang, los van je sleutel. Je kan toch koppelen en het later opnieuw proberen in Puls.',
    busy: 'Garmin vraagt even te wachten. Probeer het over enkele minuten opnieuw.', format: 'Dit lijkt geen Garmin-sleutel. Er staan geen spaties in.',
    expired: 'Deze aanvraag is verlopen. Sluit deze pagina en start opnieuw vanuit Claude.', setup: 'Deze server is nog niet klaar: PULS_SEAL ontbreekt of is te kort.',
    revoke: 'Stoppen kan altijd: trek de sleutel in bij Garmin Connect of verwijder de connector in Claude.',
  },
  en: {
    reach: { open: 'Garmin answers this server.', refused: 'Garmin refuses this server right now, whatever your key. You can connect already, but your data only arrive when Garmin lets it in again. If this lasts, use the relay script connector/relay/Code.gs from the Puls code.', busy: 'Garmin asks this server to wait a while.' },
    awake: 'The Puls server is awake.', stores: 'It stores nothing. Your key is sealed inside the connection with Claude, never on this server.',
    how: 'Connect in Claude', steps: ['Open <a>your connectors in Claude</a>, choose <b>Add</b> and then <b>Add custom connector</b>.', 'Name it <b>Puls</b> and paste this address:', 'Sign in when Claude asks. A page of this server opens where you paste your Garmin key.'],
    title: 'Connect your Garmin', intro: 'Paste your personal Garmin key. This server tests it with Garmin right away and then hands it to Claude sealed. Nobody can read it there, not even Claude.',
    make: 'Create a key in Garmin Connect', key: 'Garmin key', go: 'Connect', later: 'Connect without the test',
    refused: 'Garmin does not accept this key. Check that you copied all of it and that it has not expired.',
    blocked: 'Garmin is refusing this server right now, whatever the key. You can still connect and try again later in Puls.',
    busy: 'Garmin asks you to wait. Try again in a few minutes.', format: 'This does not look like a Garmin key. It has no spaces.',
    expired: 'This request has expired. Close this page and start again from Claude.', setup: 'This server is not ready: PULS_SEAL is missing or too short.',
    revoke: 'You can stop at any time: revoke the key in Garmin Connect or remove the connector in Claude.',
  },
  de: {
    reach: { open: 'Garmin antwortet diesem Server.', refused: 'Garmin lehnt diesen Server gerade ab, egal mit welchem Schlüssel. Du kannst schon verbinden, aber deine Daten kommen erst, wenn Garmin ihn wieder zulässt. Bleibt das so, nutze das Umwegskript connector/relay/Code.gs aus dem Code von Puls.', busy: 'Garmin bittet diesen Server, etwas zu warten.' },
    awake: 'Der Puls-Server ist wach.', stores: 'Er speichert nichts. Dein Schlüssel steckt verschlüsselt in der Verbindung mit Claude, nie auf diesem Server.',
    how: 'In Claude verbinden', steps: ['Öffne <a>deine Konnektoren in Claude</a>, wähle <b>Add</b> und dann <b>Add custom connector</b>.', 'Nenne ihn <b>Puls</b> und füge diese Adresse ein:', 'Melde dich an, wenn Claude danach fragt. Es öffnet sich eine Seite dieses Servers, auf der du deinen Garmin-Schlüssel einfügst.'],
    title: 'Verbinde dein Garmin', intro: 'Füge deinen persönlichen Garmin-Schlüssel ein. Dieser Server prüft ihn sofort bei Garmin und übergibt ihn dann verschlüsselt an Claude. Dort kann ihn niemand lesen, auch Claude nicht.',
    make: 'Schlüssel in Garmin Connect erstellen', key: 'Garmin-Schlüssel', go: 'Verbinden', later: 'Ohne Prüfung verbinden',
    refused: 'Garmin akzeptiert diesen Schlüssel nicht. Prüfe, ob du ihn vollständig kopiert hast und ob er noch gültig ist.',
    blocked: 'Garmin lehnt diesen Server gerade ab, unabhängig vom Schlüssel. Du kannst trotzdem verbinden und es später in Puls erneut versuchen.',
    busy: 'Garmin bittet um etwas Geduld. Versuch es in einigen Minuten erneut.', format: 'Das sieht nicht nach einem Garmin-Schlüssel aus. Er enthält keine Leerzeichen.',
    expired: 'Diese Anfrage ist abgelaufen. Schließe die Seite und starte in Claude neu.', setup: 'Dieser Server ist nicht bereit: PULS_SEAL fehlt oder ist zu kurz.',
    revoke: 'Du kannst jederzeit aufhören: Widerrufe den Schlüssel in Garmin Connect oder entferne den Konnektor in Claude.',
  },
  fr: {
    reach: { open: 'Garmin répond à ce serveur.', refused: 'Garmin refuse ce serveur pour le moment, quelle que soit votre clé. Vous pouvez déjà connecter, mais vos données n’arriveront que lorsque Garmin l’acceptera à nouveau. Si cela dure, utilisez le script relais connector/relay/Code.gs du code de Puls.', busy: 'Garmin demande à ce serveur de patienter.' },
    awake: 'Le serveur Puls est réveillé.', stores: 'Il ne conserve rien. Votre clé est scellée dans la connexion avec Claude, jamais sur ce serveur.',
    how: 'Connecter dans Claude', steps: ['Ouvrez <a>vos connecteurs dans Claude</a>, choisissez <b>Add</b> puis <b>Add custom connector</b>.', 'Nommez-le <b>Puls</b> et collez cette adresse :', 'Connectez-vous quand Claude le demande. Une page de ce serveur s’ouvre, où vous collez votre clé Garmin.'],
    title: 'Connectez votre Garmin', intro: 'Collez votre clé Garmin personnelle. Ce serveur la teste aussitôt chez Garmin, puis la remet scellée à Claude. Personne ne peut la lire là-bas, pas même Claude.',
    make: 'Créer une clé dans Garmin Connect', key: 'Clé Garmin', go: 'Connecter', later: 'Connecter sans test',
    refused: 'Garmin refuse cette clé. Vérifiez que vous l’avez copiée en entier et qu’elle n’a pas expiré.',
    blocked: 'Garmin refuse ce serveur pour le moment, quelle que soit la clé. Vous pouvez tout de même connecter et réessayer plus tard dans Puls.',
    busy: 'Garmin demande de patienter. Réessayez dans quelques minutes.', format: 'Cela ne ressemble pas à une clé Garmin. Elle ne contient pas d’espace.',
    expired: 'Cette demande a expiré. Fermez cette page et recommencez depuis Claude.', setup: 'Ce serveur n’est pas prêt : PULS_SEAL manque ou est trop court.',
    revoke: 'Vous pouvez arrêter à tout moment : révoquez la clé dans Garmin Connect ou supprimez le connecteur dans Claude.',
  },
} satisfies Record<Lang, object>
export type Notice = 'refused' | 'blocked' | 'busy' | 'format'
export function language(header: string | null): Lang {
  for (const part of (header ?? '').toLowerCase().split(',')) {
    const code = part.trim().slice(0, 2)
    if (code === 'nl' || code === 'en' || code === 'de' || code === 'fr') return code
  }
  return 'en'
}
const escape = (s: string) => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const style = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0a111f;color:#f2f6fd;font:16px/1.5 system-ui,sans-serif}
main{max-width:480px;margin:0 auto;padding:40px 20px}h1{font-size:30px;line-height:34px;margin:0 0 12px}h2{font-size:17px;margin:28px 0 8px}p,li{color:#b4c1d6}
form,.card{background:#131d30;border-radius:22px;padding:20px;margin-top:20px}label{display:block;font-weight:600;margin-bottom:8px}
input{width:100%;font:inherit;padding:14px;border-radius:12px;border:1px solid #48546a;background:#0a111f;color:#f2f6fd}
button{width:100%;font:600 17px system-ui,sans-serif;padding:15px;border:0;border-radius:14px;margin-top:14px;background:#5fe3c8;color:#06241d;cursor:pointer}
button.second{background:#1e2a42;color:#f2f6fd}a{color:#5fe3c8}code{display:block;overflow-wrap:anywhere;background:#0a111f;border-radius:10px;padding:12px;color:#f2f6fd}
.note{background:#3a2328;color:#ffd9d6;border-radius:14px;padding:14px;margin:16px 0 0}.fine{color:#5fe3c8;font-weight:600}small{color:#97a6c0}:focus-visible{outline:3px solid #5fe3c8;outline-offset:2px}
@media(prefers-color-scheme:light){:root{color-scheme:light}body{background:#f1f5fa;color:#0d1b2e}p,li{color:#42526b}form,.card{background:#fff}input,code{background:#f1f5fa;color:#0d1b2e}button{background:#087a66;color:#fff}button.second{background:#dfe7f1;color:#0d1b2e}a,.fine{color:#0a6f5e}.note{background:#fbe3e1;color:#6b1a1f}small{color:#5a6a82}}`
const page = (lang: Lang, title: string, body: string) =>
  `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>${style}</style></head><body><main>${body}</main></body></html>`

export function front(lang: Lang, address: string, ready: boolean, reach?: 'open' | 'refused' | 'busy') {
  const w = words[lang]
  return page(lang, 'Puls', ready
    ? `<h1>${w.awake}</h1>${reach ? `<p class="${reach === 'open' ? 'fine' : 'note'}">${w.reach[reach]}</p>` : ''}<p>${w.stores}</p><div class="card"><h2 style="margin-top:0">${w.how}</h2><ol><li>${w.steps[0].replace('<a>', '<a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">')}</li><li>${w.steps[1]}<code>${escape(address)}</code></li><li>${w.steps[2]}</li></ol></div><p><small>${w.revoke}</small></p>`
    : `<h1>Puls</h1><p class="note">${w.setup}</p>`)
}
export function form(lang: Lang, request: string, notice?: Notice) {
  const w = words[lang]
  return page(lang, w.title, `<h1>${w.title}</h1><p>${w.intro}</p>${notice ? `<p class="note" role="alert">${w[notice]}</p>` : ''}
<form method="post" action="/authorize" autocomplete="off"><input type="hidden" name="request" value="${escape(request)}">
<label for="key">${w.key}</label><input id="key" name="key" type="password" required minlength="8" maxlength="4096" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus>
<p><a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener noreferrer">${w.make}</a></p>
<button>${w.go}</button>${notice === 'blocked' || notice === 'busy' ? `<button class="second" name="anyway" value="1">${w.later}</button>` : ''}</form><p><small>${w.revoke}</small></p>`)
}
export const stale = (lang: Lang) => page(lang, 'Puls', `<h1>Puls</h1><p class="note">${words[lang].expired}</p>`)
