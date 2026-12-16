# Astrolabe

**Live demo** · [https://intellecat.github.io/astrolabe/](https://intellecat.github.io/astrolabe/)

Astrolabe is an interactive geocentric orrery built with Three.js. A silver Earth stands at the center of seven brass gear trains that trace the apparent motion of the Sun, Moon, and five naked-eye planets.

The model uses astronomical data to position each body along the zodiac. A separate gear train turns the two-tone Moon to show its phases.

## Explore the orrery

- Drag to rotate, scroll or pinch to zoom, and press **Space** to pause or resume.
- Select the date to change the time and location. Select the speed to run time forward or backward.
- Open **Ephemeris** and select a celestial body for a close-up.
- Press **M** to watch the lunar phases or **S** to follow the shadows cast by Saturn’s gears. Press **Esc** to return to the overview.

## Run locally

```sh
npm ci
npm run dev
```

Earth’s coastlines come from [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](assets/LICENSE-world-atlas).
