import fs from 'node:fs';
import path from 'node:path';
import express, { type Router } from 'express';
import helmet from 'helmet';

/** The built admin web panel (admin/dist in the repository). The same path works from src/ (dev) and dist/ (server). */
export const ADMIN_WEB_DIR = path.resolve(__dirname, '..', '..', 'admin', 'dist');

/**
 * Serves the shop admin web panel at /admin. The panel is a single page that loads only its own
 * files and calls this API on the same address, so no extra nginx setup is needed.
 */
export function adminWebRouter(): Router {
  const router = express.Router();
  const indexFile = path.join(ADMIN_WEB_DIR, 'index.html');

  router.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // blob: previews of a photo being cropped before upload
          'img-src': ["'self'", 'data:', 'blob:', 'https:'],
          // The server can run on plain http until a domain + HTTPS is set up; upgrading the panel's
          // own requests to https would break it there.
          'upgrade-insecure-requests': null,
        },
      },
    }),
  );
  router.use(
    express.static(ADMIN_WEB_DIR, {
      index: false,
      setHeaders(res, file) {
        // file names in assets/ change on every build, so they can be cached for good
        if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  router.use((req, res, next) => {
    // a missing script or style must stay a 404, not turn into the page
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/assets/')) return next();
    if (!fs.existsSync(indexFile)) {
      res
        .status(503)
        .type('text/plain')
        .send('The admin panel is not built yet. On the server run: cd ~/MeatMarine && bash deploy/update.sh');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
  return router;
}
