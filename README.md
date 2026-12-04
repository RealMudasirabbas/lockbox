# Lockbox

A free password and secrets vault for **phone and PC**. Logins, 2FA codes, secure notes and files, encrypted on your device with your master password. **No account, no cloud, no tracking.** Installs from the browser and works offline.

## Features

- **Passwords**: generator, strength meter, show/hide, copy with automatic clipboard clearing
- **2FA codes (TOTP)**: live 6-digit codes like Google Authenticator, from a setup key or `otpauth://` link
- **Secure notes and files**: recovery codes, PINs, Wi-Fi keys, ID scans (up to 5 MB each)
- **Import** from Chrome, Edge, Firefox or Bitwarden (CSV export)
- **Security check**: weak and reused passwords, plus a breach check against *Have I Been Pwned*
- **Auto-lock** after idle time, a lock button, and increasing waits after wrong passwords
- **Encrypted backups** to move your vault to another device or keep a safe copy
- Search, favourites, tags, light and dark mode, phone and desktop layouts

## How your data is protected

```
master password ──Argon2id (64 MiB, 3 passes, random salt)──▶ key-encryption key (never stored)
random 256-bit data key, stored only encrypted with that key (AES-256-GCM)
every entry ──AES-256-GCM, fresh random IV, entry id as authenticated data──▶ IndexedDB
```

- Everything about an entry is encrypted, including its **name and username**, so the stored database reveals nothing about which sites you use.
- Keys are created as **non-extractable** Web Crypto keys: page scripts can use them but can't read them out.
- AES-GCM detects any change to stored data. An encrypted entry can't be swapped onto another id.
- Changing the master password re-wraps the data key; entries don't need re-encrypting.
- A strict **Content Security Policy** lets the app connect only to itself and `api.pwnedpasswords.com`. Even an injected script would have nowhere to send data.
- The breach check uses **k-anonymity**: only the first 5 characters of a password's SHA-1 hash are sent, and the match happens on the device.
- **There is no password recovery.** If you forget the master password, the vault can't be opened by anyone. Keep a backup file and remember the password.

## Develop

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # 39 unit tests: crypto (RFC 9106 / RFC 6238 vectors), vault, import, breach check
npm run test:e2e     # 7 end-to-end tests in a real browser (Edge locally, Chrome on CI)
npm run icons        # redraw the app icons
```

| Folder | What's in it |
|--------|--------------|
| `src/core/` | Crypto, entries, vault service, TOTP, generator, CSV import, breach check: no UI code, fully unit-tested |
| `src/ui/` | React screens: setup, unlock, vault, editor, generator, security, settings |
| `test/` | Unit tests (Vitest) |
| `e2e/` | Browser tests (Playwright) |

## Limitations (honest list)

- Each device keeps its own vault; there's no automatic sync. Move entries with a backup file (*Settings → Add entries from a backup* merges them).
- It's a web app, so it can't autofill other apps or websites. Copy and paste instead.
- JavaScript can't guarantee that secrets are wiped from memory; locking drops every reference to keys and decrypted entries.

MIT licence.
