# Residents that share a body

`sheets.py` holds the sheets, tubes and per-vertex weights that adult-m, elderly and the figures derived from them are sculpted with,
and the projection of a target picture onto them. A figure that reuses another's body has its own `assets/skin.<id>/figure.py`:

    sh tools/blender/figures/reuse/stage.sh civilian-woman-b [donor id]          # women, on the depot clerk's body unless named
    zsh tools/blender/figures/reuse/stage-man.sh civilian-man-a                   # men, on adult-m's body

Both sculpt and paint the figure, build and bake it into the game and pack it into the workbench of this worktree.
