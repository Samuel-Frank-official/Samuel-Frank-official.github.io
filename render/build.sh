#!/bin/sh
# ./build.sh        full quality, about half an hour on two cores
# ./build.sh draft  half size and noisy, a few minutes
set -e
cd "$(dirname "$0")"; mkdir -p build
for f in tracer denoise; do gcc -O3 -march=native -ffast-math -fopenmp $f.c -o build/$f -lm; done
for f in lamp house tracker board; do python3 $f.py "$1"; done
python3 encode.py
