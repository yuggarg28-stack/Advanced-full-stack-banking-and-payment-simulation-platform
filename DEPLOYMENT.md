# Deployment checklist

This repository is configured for a single Render web service through `render.yaml`.

1. Create a new GitHub repository under your account and push this project.
2. Create a MongoDB Atlas database and allow the deployed service to connect.
3. In Render, choose **New → Blueprint** and select your GitHub repository.
4. Set `DB_URL` to the Atlas connection string and `JWT_SECRET` to a long random value.
5. Deploy and verify `https://<your-service>.onrender.com/health` returns `{ "status": "ok" }`.
6. Run the seed command only with development data; never commit `.env` or real credentials.

The app serves the built React client and Express API from one Render service. Payment flows are simulated with test data; no real funds or production card data should be used.
