const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const { errorHandler } = require('./middleware/errorHandler');

require('dotenv').config();

// Fail fast with a clear message when required config is missing.
const requiredEnv = ['DB_URL', 'JWT_SECRET'];
const missing = requiredEnv.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(
    `Missing required environment variable(s): ${missing.join(', ')}.\n` +
      'Copy server/.env.example to server/.env and fill in the values.'
  );
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

// CORS: same-origin requests (no Origin header) are always allowed; browser
// requests from other origins only get CORS headers when the origin is in
// CORS_ORIGINS (comma-separated). Defaults to the local dev client — set it
// to your frontend's origin when hosting the client separately.
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(null, false); // no CORS headers -> the browser blocks it
    },
  })
);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        // Profile pictures are served from Cloudinary / placeholders.
        'img-src': ["'self'", 'data:', 'https:'],
        // Lets the app run over plain http in local production-mode testing.
        'upgrade-insecure-requests': null,
      },
    },
  })
);

app.use(express.json());

// Routes
const userRoutes = require('./routes/userRoutes');
const bankRoutes = require('./routes/bankRoutes');
const adminRoutes = require('./routes/adminRoutes');
app.use('/api', userRoutes);
app.use('/api', bankRoutes);
app.use('/api', adminRoutes);

// Health check for deployment platforms (Render, Railway, etc.).
app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));

// Serve the built React app (production). Only active when the build exists.
const clientBuildPath = process.env.CLIENT_BUILD_PATH || path.join(__dirname, '..', 'client', 'build');
if (fs.existsSync(clientBuildPath)) {
  app.use(express.static(clientBuildPath));
  // SPA fallback: any non-API route serves the React app.
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  });
  console.log(`Serving client build from ${clientBuildPath}`);
} else {
  console.log(`Client build not found at ${clientBuildPath}; running API only.`);
}

// Centralized error handling (must come after routes).
app.use(errorHandler);

mongoose
  .connect(process.env.DB_URL)
  .then(() => {
    app.listen(PORT, () => console.log(`listening on ${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
