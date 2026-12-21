# Security Policy

## Supported Versions

Security fixes are applied to the latest published release on `main`:

| Version | Supported |
| --- | --- |
| `2.x` | Yes |
| `1.x` | No (please upgrade to `2.x`) |

## Privacy & Architecture Note

Santa's Voxel Workshop is a **100% client-side, zero-backend static web application**:

- No accounts, servers, databases, cookies, analytics, or third-party tracking scripts are used.
- Only local browser preferences (audio mute/volume and optional Tycoon Mode progress) are stored in `localStorage` under `voxelWorkshop.*` keys.
- Custom Wish gift names are rendered strictly in memory on local `<canvas>` textures (`CanvasTexture`) and are never transmitted over the network.
- Screenshots and WebM video clips are generated and downloaded entirely on the user's device.

## Content Security Policy (CSP)

When deployed on Vercel (`vercel.json`), responses include strict security headers:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: SAMEORIGIN`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Content-Security-Policy` restricting script/module origins to `'self'` and `https://cdn.jsdelivr.net` (Three.js r160), allowing `'unsafe-inline'` only for the ES import map and startup error fallback, and blocking external `connect-src` endpoints beyond self/CDN.

## Reporting a Vulnerability

If you discover a security vulnerability (for example: XSS via Wish labels/query params, CSP bypass, Service Worker cache poisoning, or unsafe dependency references), please **do not** open a public issue.

Instead, report it privately via [GitHub Security Advisories](https://github.com/TejaPriyan/Santa-Workshop/security/advisories).

Please include:

1. A clear description of the vulnerability and its potential impact.
2. Steps or a minimal proof-of-concept to reproduce it.
3. Any suggested fix or mitigation (optional).

The maintainer will acknowledge reports as quickly as possible and coordinate a fix before public disclosure.
