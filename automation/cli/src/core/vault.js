import { getKey } from '../security/apikey-vault-cli/lib/vault.js';

export function getVaultKey(masterPassword, keyName) {
  if (!masterPassword) {
    throw new Error('Vault master password is required.');
  }
  const entry = getKey(masterPassword, keyName);
  if (!entry.key) {
    throw new Error(`Vault entry "${keyName}" does not contain a key.`);
  }
  return entry.key;
}
