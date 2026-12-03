<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/8a45fb69-014b-4ff2-80fd-88a2e3ce5841

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Deploy to Render

This repository includes a Render Blueprint in `render.yaml`. Connect the GitHub
repository in Render and create a new Blueprint from that file. The free service
uses temporary storage, so database changes and uploaded images can be lost when
the service restarts or redeploys. Use persistent storage for production.
