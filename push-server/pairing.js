// Developer tool for the unpacked source folder. Never display an endpoint or token.
const status = document.getElementById('status');
const digest = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
async function checkPairing() {
  const {pushConfig:config} = await chrome.storage.local.get('pushConfig');
  if (!config?.enabled || !config.email) return 'Push is off in this installation.';
  const registration = await navigator.serviceWorker.getRegistration();
  const sub = await registration?.pushManager.getSubscription();
  if (!sub?.endpoint) return 'No active browser subscription found.';
  const email = config.email.trim().toLowerCase();
  const fingerprint = encode(await digest(email + '\n' + sub.endpoint));
  document.getElementById('check').textContent = encode(await digest(fingerprint));
  return email + ' · ' + new URL(config.workerUrl).hostname + ' · Pairing checksum';
}
checkPairing().then(message => { status.textContent = message; })
  .catch(error => { status.textContent = 'Could not verify the subscription (' + error.name + ').'; });
