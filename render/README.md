# How the pictures are made

The house, the Arduino and the alarm clock are rendered by a small path tracer in this folder. No 3D program is involved: `house.py`, `lamp.py` and `board.py` describe every object in numbers.

Each lamp is rendered into its own grey picture. `js/light.js` adds them up in the browser, so every light can be dimmed or coloured at any time without a new render.

```sh
./build.sh draft   # quick preview
./build.sh         # full quality
```

Needs gcc, Python 3, numpy, OpenCV and Pillow. The alarm clock uses the measurements of my own case.
