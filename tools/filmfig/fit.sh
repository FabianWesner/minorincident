#!/bin/sh
# fit.sh OUT.png NAME [views=f34,b34,side] [at=handL tall=.36 dz=-.04] [only=gloves,bands] [body=stout] [film] [size=600]: clothes fitted on a body in clay, in about 10 seconds
# and without Blender or its queue. NAME = a recipe. The kit's own code on the real base meshes, at rest: no movement, hair, stuffs or checks, so a build with figure.sh still decides.
# at = close-up round a joint; film = the detailed model (slow, use it with only=). Pink = the inside of a cloth is seen. KIT=/dir takes another copy of the filmfig folder.
exec nice -n 10 "$(ls -d /Applications/Blender.app/Contents/Resources/*/python/bin/python3.* | head -1)" -B "$(dirname "$0")/fit.py" "$@"
