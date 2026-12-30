#!/bin/sh
# blender.sh ARGS..: Blender without a window. A crash of Blender itself (exit 133 or 134: a trap or an abort) is run again, twice at most.
# 12-30: 13 crashes in one day, all in the threads that compile the Metal kernels (ccl::ShaderCache): 7 at a file path that is no path, 5 in ccl::path_cache_get, 1 in the driver.
# An error in our own script ends with 1 and is never run again, it goes back to the caller as it is.
for I in 1 2 3; do
  E=0; nice -n 10 "${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b --factory-startup --python-exit-code 1 "$@" < /dev/null || E=$?
  case $E in 133|134) echo "BLENDER CRASHED, exit $E, run $I of 3";; *) exit $E;; esac
done
exit $E
