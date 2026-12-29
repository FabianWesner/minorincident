# bld.police-station

Municipal police hall, 12 m deep × 16 m wide × 6.85 m tall. A two-storey vaulted arcade faces the street. Divided transoms, a stepped enamel seal, limestone fins and a cantilevered duty canopy mark the +X entrance. A lower archive wing shares the east-facing passage. Roof banks, planted sills and rain caps use the same palette as the street. Glass, clay and tar have stable material tokens so the renderer can add reflections, running bond and membrane seams after batching.

Interface anchors (Blender XYZ; export maps to game X,Z,-Y): entranceSocket (3.25,-3,.2), armorySocket (1.3,3,.2), yardEntrySocket (5.5,6.3,.2), coverLeftSocket (4.25,-5.6,.2), coverRightSocket (4.25,-.4,.2). DoorMain hinge (3,-4,.28), initial Blender rotation -90° Z, exported -90° Y, with ss_door initialState=open. Fixed ss_physics and col:* wall proxies; the apertures remain open. Level lane places prop.armory-table via the armory anchor and the existing police bridge checkpoint kit, officers, gate, mission/nav and lighting systems. No emitting fixture is modeled here.

The three directly authored tiers have 25,256 / 7,160 / 3,840 triangles and eight draws each. LOD1 omits the fanlight rays, flowers and corbels. LOD2 retains the arches, caps, rails and cover. Both joints and all sockets stay in each tier.
