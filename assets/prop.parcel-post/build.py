from sslib.street_frontages import run
from sslib.backyards import postbox

run('prop.parcel-post', __file__, recipe=postbox)
