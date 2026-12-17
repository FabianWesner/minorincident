# Metal backend review

Compared seed 1 on local main 42b501a7f and again on ebd65fc1a in headless Chromium at 960×600. Each sheet pairs WebGL2 and WebGPU at HIGH, then LOW. The game reported the requested backend and tier in all twelve sessions. The patched run recorded 108 stops with zero render errors. The last three farm shots use a controlled move into the field. No backend-specific visual defect stood out at these stops.

- [L6](L6.jpg) covers emergency lighting, first-person weapons, the platform fight and tunnel through tick 10931. The two tiers follow slightly different paths.
- [L9](L9.jpg) covers the cab, gun, train approach and crossing through tick 3451. The last three frames hold the trigger and steer the gun through tick 3571.
- [L10](L10.jpg) covers the building at tick 9361, roadside corn and hiding among the rows.

## L10 WebGPU investigation

The original parser failure did not recur. I instrumented TextureNode.value assignments and GPUDevice.createShaderModule, checking compilation info in addition to page and console errors. The pre-change run from cure-disperse-ready reached progression without errors. It exposed two changes in sampler requirements.

- Three r186 caches material map references by property. Its shared map node switched in both directions between nearest-only RGBA8 and filtered RGBA8. The cure dust and torch used DataTexture defaults. Both now use the same mipmapped linear settings as regular colour maps. This also smooths the 64-pixel sprites.
- During warmup the health bar mask switched from nearest-only RGBA8 to linear RGBA16F. Its opaque fallback now matches the resolved scene target.

The trace showed no crowd change between filterable and unfilterable layouts. Both living and frozen draws now inherit shader sharing keys that include the pose and albedo layouts. Colour and pose images can still vary per object. Corn uses a fixed texture and showed no sampler transition.

After the changes neither run showed a filterable to unfilterable transition in either direction. Three's PMREM setup and a compressed-to-RGBA colour swap remained filterable. The checkpoint run reached progression at tick 60842. The full seed 1 run entered the epilogue at 64801, credits at 68462 and progression at 74522. I switched HIGH to LOW and back at 72002 and 73502. All 794 shader modules compiled, including 11 referencing nodeUniform36_sampler. No uncaptured GPU or page errors. The runs used accelerated bot steps and five seconds of real-time epilogue play. These observations establish a mitigation, but cannot attribute the original rare failure to a particular draw.

Typecheck passed. ESLint found no errors and five existing function-length warnings in render-contracts. All 159 tests across 16 files passed with one worker, including the architecture guards and new sprite and atlas contracts. No simulation, layout or camera changes.
