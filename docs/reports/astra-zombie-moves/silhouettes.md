# Standing silhouette comparisons

[Colour sheet](contacts.jpg) · [WebGPU HIGH masks](masks.png) · [Review and reproduction](README.md)

Each cell gives **wind-up peak / contact**. The rule fails a pair if both unrounded scores exceed 0.80 in the same facing. No pair failed. A higher intersection over union (IoU) means more similar outlines.

The gallery holds the runner asset, right lead, camera, scale and actor positions constant across moves. The three actors face −45°, 45° and 135° in the same game-camera frame at zoom 1, 1280 × 720. The screamer calls are deliberately posed on this same rig. WebGPU HIGH sampled the complete motion, while the other runs staged the keys directly. The front and rear actors sit to either side of screen centre, so these are game-camera views with perspective.

The production crowd ID pass isolates the body without floor, shadow, label or health bar. The [comparison](../../../tools/qa/zombie-moves/masks.ts) retains magenta pixels with R and B ≥ 200 and G ≤ 60. For each fixed region and key it divides the shared pixel count by the pixel count in either mask. It never recentres or rescales individual poses. Steps and weight shifts count. The colour sheet also includes the pose ten ticks after impact.

| Technique | Wind-up peak tick | Contact tick |
| --- | ---: | ---: |
| Reach | 12 | 21 |
| Rake | 12 | 21 |
| Overhead claw (cleave) | 16 | 29 |
| Shove | 13 | 23 |
| Bite | 13 | 24 |
| Stumble | 15 | 27 |
| Flail | 12 | 22 |
| Howl | 27 | 48 |
| Shriek | 31 | 55 |

These are staged base timings. In a fight the same phase mapping uses the actual warning duration after the existing type floor and individual variation.

## WebGPU HIGH

| Move pair | Front W/C | Side W/C | Back W/C |
|---|---|---|---|
| reach / rake | 0.483/0.470 | 0.708/0.396 | 0.516/0.636 |
| reach / cleave | 0.561/0.656 | 0.611/0.614 | 0.637/0.643 |
| reach / shove | 0.581/0.667 | 0.653/0.653 | 0.563/0.752 |
| reach / bite | 0.529/0.640 | 0.656/0.661 | 0.567/0.721 |
| reach / stumble | 0.506/0.627 | 0.551/0.585 | 0.517/0.582 |
| reach / flail | 0.536/0.526 | 0.703/0.506 | 0.522/0.617 |
| reach / howl | 0.598/0.296 | 0.757/0.129 | 0.620/0.393 |
| reach / shriek | 0.536/0.478 | 0.541/0.259 | 0.660/0.448 |
| rake / cleave | 0.576/0.521 | 0.569/0.533 | 0.638/0.707 |
| rake / shove | 0.526/0.560 | 0.741/0.485 | 0.539/0.688 |
| rake / bite | 0.626/0.458 | 0.684/0.451 | 0.655/0.707 |
| rake / stumble | 0.423/0.558 | 0.606/0.503 | 0.349/0.645 |
| rake / flail | 0.442/0.500 | 0.576/0.589 | 0.415/0.500 |
| rake / howl | 0.497/0.488 | 0.760/0.207 | 0.569/0.499 |
| rake / shriek | 0.510/0.626 | 0.625/0.429 | 0.551/0.595 |
| cleave / shove | 0.505/0.663 | 0.538/0.597 | 0.561/0.763 |
| cleave / bite | 0.588/0.683 | 0.613/0.605 | 0.716/0.741 |
| cleave / stumble | 0.413/0.660 | 0.455/0.684 | 0.463/0.719 |
| cleave / flail | 0.525/0.489 | 0.543/0.705 | 0.474/0.593 |
| cleave / howl | 0.546/0.338 | 0.596/0.178 | 0.594/0.479 |
| cleave / shriek | 0.484/0.507 | 0.455/0.363 | 0.585/0.605 |
| shove / bite | 0.624/0.542 | 0.685/0.539 | 0.641/0.729 |
| shove / stumble | 0.643/0.591 | 0.631/0.576 | 0.527/0.661 |
| shove / flail | 0.500/0.630 | 0.568/0.650 | 0.497/0.633 |
| shove / howl | 0.630/0.421 | 0.672/0.132 | 0.762/0.429 |
| shove / shriek | 0.776/0.616 | 0.706/0.313 | 0.723/0.524 |
| bite / stumble | 0.452/0.695 | 0.564/0.647 | 0.418/0.662 |
| bite / flail | 0.472/0.426 | 0.581/0.482 | 0.460/0.560 |
| bite / howl | 0.695/0.284 | 0.686/0.132 | 0.696/0.470 |
| bite / shriek | 0.649/0.427 | 0.633/0.261 | 0.621/0.509 |
| stumble / flail | 0.569/0.458 | 0.570/0.536 | 0.714/0.633 |
| stumble / howl | 0.548/0.327 | 0.542/0.144 | 0.513/0.534 |
| stumble / shriek | 0.607/0.514 | 0.654/0.332 | 0.542/0.589 |
| flail / howl | 0.552/0.449 | 0.633/0.180 | 0.533/0.423 |
| flail / shriek | 0.495/0.499 | 0.566/0.407 | 0.548/0.501 |
| howl / shriek | 0.660/0.446 | 0.608/0.423 | 0.769/0.606 |

## WebGPU LOW

| Move pair | Front W/C | Side W/C | Back W/C |
|---|---|---|---|
| reach / rake | 0.482/0.479 | 0.698/0.400 | 0.513/0.632 |
| reach / cleave | 0.560/0.659 | 0.611/0.613 | 0.637/0.657 |
| reach / shove | 0.588/0.671 | 0.654/0.653 | 0.563/0.752 |
| reach / bite | 0.524/0.640 | 0.650/0.660 | 0.566/0.722 |
| reach / stumble | 0.507/0.626 | 0.551/0.583 | 0.522/0.580 |
| reach / flail | 0.538/0.525 | 0.703/0.506 | 0.520/0.614 |
| reach / howl | 0.465/0.258 | 0.697/0.125 | 0.535/0.314 |
| reach / shriek | 0.427/0.369 | 0.519/0.238 | 0.568/0.389 |
| rake / cleave | 0.567/0.533 | 0.569/0.538 | 0.634/0.706 |
| rake / shove | 0.529/0.567 | 0.755/0.495 | 0.539/0.686 |
| rake / bite | 0.626/0.466 | 0.690/0.458 | 0.651/0.702 |
| rake / stumble | 0.424/0.563 | 0.605/0.509 | 0.353/0.646 |
| rake / flail | 0.438/0.497 | 0.571/0.592 | 0.416/0.496 |
| rake / howl | 0.405/0.434 | 0.688/0.194 | 0.488/0.448 |
| rake / shriek | 0.404/0.511 | 0.600/0.397 | 0.467/0.519 |
| cleave / shove | 0.510/0.672 | 0.538/0.606 | 0.563/0.776 |
| cleave / bite | 0.580/0.666 | 0.612/0.594 | 0.716/0.750 |
| cleave / stumble | 0.413/0.652 | 0.454/0.666 | 0.463/0.712 |
| cleave / flail | 0.524/0.499 | 0.542/0.722 | 0.473/0.598 |
| cleave / howl | 0.434/0.318 | 0.549/0.169 | 0.494/0.409 |
| cleave / shriek | 0.387/0.437 | 0.427/0.337 | 0.492/0.513 |
| shove / bite | 0.635/0.544 | 0.691/0.538 | 0.660/0.730 |
| shove / stumble | 0.639/0.593 | 0.631/0.578 | 0.528/0.660 |
| shove / flail | 0.506/0.628 | 0.569/0.646 | 0.496/0.633 |
| shove / howl | 0.520/0.381 | 0.631/0.128 | 0.657/0.363 |
| shove / shriek | 0.620/0.498 | 0.664/0.294 | 0.595/0.457 |
| bite / stumble | 0.457/0.692 | 0.567/0.644 | 0.424/0.661 |
| bite / flail | 0.470/0.425 | 0.576/0.481 | 0.460/0.559 |
| bite / howl | 0.564/0.234 | 0.630/0.127 | 0.582/0.366 |
| bite / shriek | 0.525/0.335 | 0.593/0.240 | 0.519/0.431 |
| stumble / flail | 0.568/0.457 | 0.571/0.535 | 0.715/0.631 |
| stumble / howl | 0.442/0.286 | 0.500/0.143 | 0.440/0.456 |
| stumble / shriek | 0.471/0.418 | 0.623/0.306 | 0.463/0.505 |
| flail / howl | 0.448/0.409 | 0.581/0.172 | 0.454/0.364 |
| flail / shriek | 0.387/0.424 | 0.544/0.377 | 0.469/0.430 |
| howl / shriek | 0.646/0.474 | 0.624/0.460 | 0.715/0.579 |

## WebGL2 HIGH

| Move pair | Front W/C | Side W/C | Back W/C |
|---|---|---|---|
| reach / rake | 0.483/0.478 | 0.695/0.400 | 0.512/0.632 |
| reach / cleave | 0.562/0.661 | 0.610/0.613 | 0.637/0.657 |
| reach / shove | 0.586/0.673 | 0.652/0.655 | 0.562/0.751 |
| reach / bite | 0.524/0.642 | 0.649/0.660 | 0.565/0.720 |
| reach / stumble | 0.505/0.626 | 0.551/0.582 | 0.522/0.581 |
| reach / flail | 0.537/0.526 | 0.704/0.508 | 0.521/0.616 |
| reach / howl | 0.464/0.258 | 0.698/0.125 | 0.533/0.315 |
| reach / shriek | 0.426/0.370 | 0.519/0.238 | 0.566/0.391 |
| rake / cleave | 0.562/0.533 | 0.569/0.537 | 0.632/0.707 |
| rake / shove | 0.526/0.570 | 0.756/0.494 | 0.541/0.687 |
| rake / bite | 0.625/0.464 | 0.689/0.456 | 0.651/0.701 |
| rake / stumble | 0.424/0.564 | 0.604/0.508 | 0.354/0.646 |
| rake / flail | 0.436/0.495 | 0.572/0.592 | 0.418/0.494 |
| rake / howl | 0.406/0.435 | 0.689/0.195 | 0.488/0.448 |
| rake / shriek | 0.403/0.512 | 0.602/0.396 | 0.469/0.517 |
| cleave / shove | 0.509/0.673 | 0.539/0.605 | 0.562/0.778 |
| cleave / bite | 0.580/0.665 | 0.612/0.593 | 0.715/0.750 |
| cleave / stumble | 0.413/0.652 | 0.456/0.666 | 0.463/0.713 |
| cleave / flail | 0.524/0.500 | 0.544/0.721 | 0.474/0.598 |
| cleave / howl | 0.435/0.318 | 0.547/0.169 | 0.492/0.411 |
| cleave / shriek | 0.387/0.438 | 0.429/0.334 | 0.490/0.511 |
| shove / bite | 0.637/0.543 | 0.691/0.538 | 0.659/0.732 |
| shove / stumble | 0.639/0.594 | 0.630/0.577 | 0.528/0.662 |
| shove / flail | 0.505/0.631 | 0.570/0.646 | 0.497/0.633 |
| shove / howl | 0.520/0.382 | 0.633/0.128 | 0.658/0.365 |
| shove / shriek | 0.619/0.501 | 0.664/0.293 | 0.594/0.458 |
| bite / stumble | 0.459/0.691 | 0.566/0.644 | 0.424/0.665 |
| bite / flail | 0.469/0.426 | 0.578/0.481 | 0.461/0.561 |
| bite / howl | 0.564/0.233 | 0.629/0.127 | 0.580/0.369 |
| bite / shriek | 0.524/0.334 | 0.595/0.238 | 0.519/0.433 |
| stumble / flail | 0.566/0.455 | 0.575/0.535 | 0.713/0.628 |
| stumble / howl | 0.444/0.287 | 0.501/0.142 | 0.442/0.457 |
| stumble / shriek | 0.473/0.420 | 0.623/0.305 | 0.461/0.505 |
| flail / howl | 0.448/0.408 | 0.580/0.173 | 0.456/0.365 |
| flail / shriek | 0.387/0.425 | 0.546/0.376 | 0.468/0.431 |
| howl / shriek | 0.646/0.474 | 0.624/0.461 | 0.715/0.580 |

## WebGL2 LOW

| Move pair | Front W/C | Side W/C | Back W/C |
|---|---|---|---|
| reach / rake | 0.482/0.478 | 0.696/0.400 | 0.512/0.632 |
| reach / cleave | 0.561/0.661 | 0.610/0.614 | 0.636/0.657 |
| reach / shove | 0.586/0.673 | 0.653/0.655 | 0.561/0.751 |
| reach / bite | 0.524/0.642 | 0.649/0.661 | 0.565/0.720 |
| reach / stumble | 0.505/0.626 | 0.551/0.582 | 0.522/0.581 |
| reach / flail | 0.537/0.526 | 0.704/0.507 | 0.521/0.615 |
| reach / howl | 0.464/0.258 | 0.699/0.125 | 0.533/0.315 |
| reach / shriek | 0.426/0.370 | 0.520/0.238 | 0.566/0.391 |
| rake / cleave | 0.562/0.533 | 0.569/0.537 | 0.632/0.707 |
| rake / shove | 0.526/0.570 | 0.756/0.494 | 0.541/0.687 |
| rake / bite | 0.625/0.464 | 0.689/0.456 | 0.651/0.701 |
| rake / stumble | 0.424/0.564 | 0.604/0.508 | 0.354/0.646 |
| rake / flail | 0.436/0.495 | 0.572/0.592 | 0.418/0.494 |
| rake / howl | 0.406/0.435 | 0.689/0.195 | 0.488/0.448 |
| rake / shriek | 0.403/0.512 | 0.602/0.396 | 0.469/0.517 |
| cleave / shove | 0.509/0.673 | 0.539/0.605 | 0.562/0.778 |
| cleave / bite | 0.580/0.665 | 0.612/0.593 | 0.715/0.750 |
| cleave / stumble | 0.413/0.652 | 0.456/0.666 | 0.463/0.713 |
| cleave / flail | 0.524/0.500 | 0.544/0.721 | 0.474/0.598 |
| cleave / howl | 0.435/0.318 | 0.547/0.169 | 0.492/0.411 |
| cleave / shriek | 0.387/0.438 | 0.429/0.334 | 0.490/0.511 |
| shove / bite | 0.637/0.543 | 0.691/0.538 | 0.659/0.732 |
| shove / stumble | 0.639/0.594 | 0.630/0.577 | 0.528/0.662 |
| shove / flail | 0.505/0.631 | 0.570/0.646 | 0.497/0.633 |
| shove / howl | 0.520/0.382 | 0.633/0.128 | 0.658/0.365 |
| shove / shriek | 0.619/0.501 | 0.664/0.293 | 0.594/0.458 |
| bite / stumble | 0.459/0.691 | 0.566/0.644 | 0.424/0.665 |
| bite / flail | 0.469/0.426 | 0.578/0.481 | 0.461/0.561 |
| bite / howl | 0.564/0.233 | 0.629/0.127 | 0.580/0.369 |
| bite / shriek | 0.524/0.334 | 0.595/0.238 | 0.519/0.433 |
| stumble / flail | 0.566/0.455 | 0.575/0.535 | 0.713/0.628 |
| stumble / howl | 0.444/0.287 | 0.501/0.142 | 0.442/0.457 |
| stumble / shriek | 0.473/0.420 | 0.623/0.305 | 0.461/0.505 |
| flail / howl | 0.448/0.408 | 0.580/0.173 | 0.456/0.365 |
| flail / shriek | 0.387/0.425 | 0.546/0.376 | 0.468/0.431 |
| howl / shriek | 0.646/0.474 | 0.624/0.461 | 0.715/0.580 |
