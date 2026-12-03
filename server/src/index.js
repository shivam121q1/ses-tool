import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sesRoutes from './routes/sesRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  app.use('/api', sesRoutes);

  // Serve compiled frontend if present
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || err.$metadata?.httpStatusCode || 400;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      ok: false,
      error: err.message || 'Internal server error',
      code: err.name || 'Error',
    });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Amazon SES Studio API listening on http://localhost:${PORT}`);
  });
}
