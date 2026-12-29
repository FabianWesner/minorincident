from sslib.street_frontages import run
from sslib.roadside import abutment

run('kit.sheared-abutments', __file__, recipe=abutment, physics=False)
