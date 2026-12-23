# S24 — The Badge Game (Version 0.2)

A tripleS-inspired fan-made party game. Version 0.2 builds on the original project and adds a live multiplayer lobby, player readiness, host-controlled team shuffling, balanced random teams, and a Firebase-synchronized room badge leaderboard.

## Run locally

Use VS Code Live Server, or run a local web server. Do not open `index.html` directly because the app uses JavaScript modules.

## Firebase setup

This archive preserves the Firebase web-app configuration from the previously tested Version 1 project.

Required Firebase services:
1. Authentication → Sign-in method → enable **Anonymous**.
2. Realtime Database → create a database.
3. Ensure the database URL in `firebase-config.js` matches your Realtime Database instance.

The app uses Realtime Database paths under `rooms/{ROOM_CODE}`:
- `host`, `status`, `season`, `gameIndex`
- `players/{uid}`: player name, member, ready state, team, badge IDs and badge count
- `teams`: shared team assignments

### Prototype database rules

If you are still using the original development rules, they are permissive and allow authenticated users to read/write room data. They are suitable only for private testing. Do not treat client-side host controls as security: a determined user could bypass UI restrictions while the database rules remain permissive.

Before a public launch, add room-scoped validation rules, restrict each player to their own readiness/presence data, restrict room-level game/team changes to the host, and protect score/badge writes against client tampering. Enable Firebase App Check and usage limits. Never publish service-account credentials.

## Version 0.2 multiplayer features

- Room creation and joining with a five-character room code.
- Live player list with member portraits and ready status.
- Ready / Not Ready toggle for each player.
- Host-only team shuffle and season start controls in the interface.
- Balanced random assignment into Team A and Team B, stored in Firebase.
- Start is enabled only when at least two players are present, everyone is ready, and teams have been assigned.
- Room leaderboard sorts players by their synchronized room badge totals.
- Player records are removed on disconnect using Realtime Database `onDisconnect`.
- If the host disconnects, the remaining room can elect a new host.

## Testing checklist

1. Open the same GitHub Pages or Live Server app on two devices/browsers.
2. On Device 1, select a member, enter a name, and create a room.
3. Copy the five-character room code.
4. On Device 2, select a different member, enter a name, and join using that code.
5. Confirm both devices see both players without refreshing.
6. Ready up on both devices. Confirm the ready count updates on both.
7. Confirm only the host sees team shuffle and start controls.
8. Shuffle teams on the host device. Confirm both devices show the same assignments.
9. Start should remain disabled until all players are ready and teams are assigned.
10. Earn a badge in a room challenge and return to the lobby to confirm the leaderboard count updates.

## Important scope note

The season game list and reusable sample challenge shell are carried over from Version 1. Version 0.2 implements the lobby/team/room leaderboard milestone; it does not yet implement the final custom mechanics for every listed minigame, full anti-cheat scoring, hidden missions, or production-secure database rules.

## Deploy to GitHub Pages

1. Upload the project files and `assets/` folder to your GitHub repository.
2. In repository Settings → Pages, select **Deploy from a branch**, choose `main` and `/ (root)`.
3. Save and wait for the Pages URL.
4. Test the deployed app on two devices.
