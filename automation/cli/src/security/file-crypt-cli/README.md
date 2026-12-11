# file-crypt

Encrypt and decrypt a file or every regular file in a directory using AES-256-GCM and a key derived from a passphrase with scrypt. The CLI uses Node's built-in cryptography and does not store passphrases or keys.

## Usage

```powershell
node bin/index.js encrypt .\private.txt
node bin/index.js decrypt .\private.txt.enc
node bin/index.js encrypt .\private-folder --dry-run --json
```

An interactive passphrase prompt does not echo the input. For automation, pass the passphrase through standard input (`--password-stdin`); do not place it in command arguments. Originals are retained, existing outputs are never overwritten, and directory operations skip symbolic links. Directory files are encrypted individually and retain their relative names with an `.enc` suffix.

Options:

- `--out <path>` chooses the output file or directory.
- `--dry-run` reports destinations without writing files or requesting a passphrase.
- `--json` emits structured results.
- `--password-stdin` reads a passphrase from standard input.

The encrypted format uses a random salt, nonce, and authentication tag for each file. A wrong passphrase or altered ciphertext is rejected before the destination is published. Keep an independent backup of the passphrase; it cannot be recovered.

## Development

```powershell
npm test
```
