# Holdout

Your phone is the gun. Your room is the map. Runs in the phone's browser, nothing to install.

**Zombies**: mark your room's corners, then zombies smash through the walls in waves. Shoot, board the holes back up, and pick an upgrade after each wave. Solo or with friends in the same room.

**Versus**: phone against phone. The camera finds people, so when you aim at another player and fire, their phone takes the hit.

## Put it online

The camera only works on an `https` address, so opening `index.html` from a folder will not work.

1. Put these files in a public GitHub repo.
2. In the repo: Settings > Pages > Deploy from a branch > `main`, `/ (root)` > Save.
3. After a minute or two, open the address it shows on your phone.

## What phones can do

| Phone | Zombies | Versus |
| --- | --- | --- |
| Android with ARCore, in Chrome | Walk around the room | Yes |
| Other Android, iPhone (Safari) | Stand in one spot and turn | Yes |
| Computer | Drag to look, WASD to walk, Space to fire, R reload, Q swap, F aim, E board up | For testing |

## Good to know

- Play upright or sideways, and turn the phone any time. If auto-rotate is off, use the **Turn sideways** button on the home or pause screen (Android).
- Camera pictures never leave the phone. Finding people happens on the phone itself.
- Phones link directly to each other. Several free public services are tried at once just to introduce them, using the 4-letter code, and those notes are encrypted. Same Wi-Fi works best. A dropped link reconnects by itself.
- Friends in Zombies must mark the **same first two corners in the same order** as the host. That is what puts the zombies in the same spot for everyone.
- Versus with 3 or more people tells players apart by their clothes, so wear different colours.
- Furniture does not hide zombies yet.
- Play it safe: clear the floor, and only aim at people who are playing.

## Where things are

| File | What it does |
| --- | --- |
| `js/weapons.js` | Gun damage, speed, ammo. Easiest place to change things |
| `js/horde.js` | Zombie waves, health, speed, upgrades |
| `js/duel.js` | Versus rules: health, respawn, score to win |
| `js/room.js` | Room corners, walls, where zombies break in |
| `js/looks.js` | Telling players apart, headshots, distance |
| `js/sense.js` | Camera, motion sensor, room tracking |
| `js/detect.js`, `js/detect-worker.js` | Finding people in the camera picture |
| `js/net.js`, `js/mail.js` | Linking phones |
| `js/survive.js`, `js/versus.js` | The two modes on screen |
| `js/zombieview.js`, `js/gun.js`, `js/roomview.js`, `js/paint.js` | The 3D art, all made in code |
| `js/sound.js` | The sounds, also made in code |

Run the tests with `npm test`.

## Releasing a change

Raise the version number in `version.json`, `index.html` and `check.html` (the tests check that they match). Phones then load the new version by themselves the next time the game is opened.
