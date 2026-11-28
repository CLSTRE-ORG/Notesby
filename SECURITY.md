# Security Policy

## Supported Versions

Only the latest release of Notesby receives active security updates and patches.

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |
| < 1.0   | No        |

## Reporting a Vulnerability

If you discover a security vulnerability within Notesby, please do not open a public issue.

Please report all security vulnerabilities privately:

- **Security Contact**: Email security vulnerabilities to [security@clstre.com](mailto:security@clstre.com).
- **GitHub Security Advisories**: You can also use the "Report a vulnerability" button under the **Security** tab of this repository.

Please include:

- A clear description of the vulnerability and its potential impact.
- Steps or code to reproduce the issue.
- Suggested fixes or mitigations if available.

We acknowledge all vulnerability reports within 48 hours and work to issue patches promptly.

## Built-in Protections

- **Authentication**: bcrypt password hashing, 12-character minimum password, random 256-bit session tokens stored only as SHA-256 hashes, `HttpOnly` + `SameSite=Lax` (and `Secure` in production) cookies.
- **Brute-force defence**: shared (database-backed, multi-instance) rate limits on sign-in, setup, signup and uploads; constant-time credential checks.
- **CSRF**: every state-changing request must be same-origin (Origin/Host verified in middleware).
- **XSS**: raw HTML in Markdown is escaped, link/image URLs are restricted to safe protocols, and JSON-LD is escaped.
- **Uploads**: content-sniffed image validation (extension and client MIME ignored), script-bearing SVGs rejected, 5 MB limit, sandboxed media responses.
- **Data exposure**: internal errors are logged server-side only; admin and API responses are `no-store`.
- **Staging**: non-production hosts are kept out of search engines (see `docs/deployment-guide.md`).
