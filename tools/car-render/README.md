Turntable frames for the app's car picture (app/HorizonLongWave/Assets/car).

1. Put the car model at `car.stl` here (not in the repo).
2. `python3 seg.py` converts it to `car.glb` (front +x, y up, 4 units long).
3. Serve this folder with three.js in `node_modules` and run `python3 frames.py`: 180 frames, 2° apart, frame 0 = front three-quarter.
4. Resize to 832×384 WebP into the app's Assets/car folder.

The car is rendered in one satin grey, lit from above like the garage spotlight.
