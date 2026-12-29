# Litsen

An anonymous peer-support community prototype with a sharing board, buddy requests, private chat and browser voice calls.

The nature theme includes an animated sunrise landscape, drifting leaves and birds, and optional synthesized river and bird ambience. Use Nature sounds to control volume and motion. Audio starts only after a user enables it and stops when a voice call begins.

## Install on iPhone and Android

Litsen includes a progressive web app (PWA) manifest, home-screen icons and an install button. Once the app is hosted at a public HTTPS address, share that address with users. On iPhone, open it in Safari, tap Share and choose Add to Home Screen. On Android, open it in Chrome and choose Install app or Add to Home screen. This creates a home-screen app. It does not publish Litsen to the Apple App Store or Google Play.

The install link becomes available only after hosting. Keep all files in this folder together when deploying the Python server. The server must support the routes in server.py and be served through HTTPS.

## Run locally

Install Python 3, then open a terminal in this folder and run:

    python server.py

Open http://localhost:8000. Join with an anonymous name. To try two accounts, use a separate browser or private window, join with a different name, and share a post. From the other account, connect to the post. Accept the request under Buddy requests, then open the chat and choose Start voice call. The recipient must accept the call and allow microphone access.

## Connecting over the internet

Host the Python application on a server reachable by both users and serve it through HTTPS. Browsers require HTTPS or localhost for microphone access. The default voice connection uses a public STUN service. Some networks also require a TURN relay. The server accepts a JSON array of WebRTC ICE server settings in the LITSEN_ICE_SERVERS environment variable. The PORT environment variable sets the listening port.

## Prototype limitations

Profiles, posts, messages and requests are held in server memory and disappear when the server restarts. This prototype has no durable accounts, moderation tools, reporting or production deployment setup. The browser-only HTML view can be opened for a visual preview, but chat and calls require the running server. Example posts are labeled as examples and cannot receive requests.
