from sslib.street_frontages import run
from sslib.spill import breach

run('decay.breached-line', __file__, recipe=breach)
