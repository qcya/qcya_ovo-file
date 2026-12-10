# Planet appearance sources

## Jupiter: Cassini global cloud map

- File: `jupiter-cassini.jpg`, 2048 × 1024 pixels.
- Source: [Cassini's Best Maps of Jupiter (Cylindrical Map), PIA07782](https://science.nasa.gov/photojournal/cassinis-best-maps-of-jupiter-cylindrical-map/).
- Credit: NASA/JPL/Space Science Institute.
- Observation: Cassini images from December 11–12, 2000, assembled into a global cylindrical map. The Great Red Spot and cloud belts are photographic features of this historical mosaic, not current weather.
- Download: `https://assets.science.nasa.gov/dynamicimage/assets/science/psd/photojournal/pia/pia07/pia07782/PIA07782.jpg?w=2048&h=1024&fit=clip`
- Used by both flight renderers and the atlas Jupiter preview. The atlas preview uses a spherical projection of this map and simulated directional lighting.

## Saturn rings

The ring renderer and atlas preview use approximate C/B/A ring radii and the Cassini division, informed by the [NASA Saturnian Rings Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html) and [NASA PDS Ring-Moon Systems Node ring statistics](https://pds-rings.seti.org/saturn/saturn_rings_table.html). Broad relative opacity and color are display choices. Fine stripes are deterministic illustrative detail; they are not a reconstruction of measured individual ringlets. The flight rendering uses one inclined ring plane and resolves front/back planet occlusion geometrically in both WebGL and Canvas.

## Saturn cloud appearance: NASA VTAD model texture

- File: `saturn-nasa-vtad.jpg`, 2048 × 1024 pixels.
- Source: [NASA Saturn 3D Model](https://science.nasa.gov/resource/saturn-3d-model/), credited to NASA Visualization Technology Applications and Development (VTAD).
- Official model: `https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/s/Saturn_1_120536.glb`.
- Source GLB SHA-256: `8dbfde533b13e938408d8aded1d1ce48a084806233f67775371d83013dba7d38`.
- The model's `saturn_diff.jpg` image is a six-face UV atlas. `saturn-texture-build.py` uses the original body mesh, ray/triangle intersections and its original texture coordinates to reproject that image into a cylindrical texture. Unused white UV-atlas regions are excluded. Color is not enhanced.
- This is a model's display texture. NASA's model page does not establish a specific observation date, instrument, global observational mosaic, or natural-color calibration. It is not described here as real-time weather or a newly measured global map.
- The [JPL Solar System Simulator Saturn map](https://space.jpl.nasa.gov/tmaps/saturn.html) was examined but not used; JPL explicitly describes that older illustration as fictional. [Cassini's natural-color Saturn image, PIA05389](https://science.nasa.gov/photojournal/saturn-in-color/), was used only as a qualitative visual reference for restrained cloud contrast.
- The atlas image uses the same reprojected texture, with latitude aligned to the ring plane. Geometry is sampled at 2048 × 2048 pixels, filtered with premultiplied alpha, and saved as a 1024 × 1024 lossless WebP to reduce ring-edge stair steps. The existing ring radii, Cassini division and geometric front/back occlusion remain unchanged.

To reproduce: run `python saturn-texture-build.py` (or pass `--source` with the downloaded GLB), then call `sphere_asset({'id':'saturn','style':'saturn'})` from `atlas-build.py`. The checked-in assets require no live NASA requests at runtime.

## Sun and surface bases

The Sun uses a procedural photospheric sphere, limb darkening, granulation, and illustrative dark spots. These are fixed-seed visual features, not real-time solar observations. Background: [NASA Sunspots](https://science.nasa.gov/sun/sunspots/) and [NASA The Sun](https://www.nasa.gov/image-article/sun/).

Surface bases and local terrain detail are explicitly fictional future infrastructure. They appear only on catalog entries approved by `landing-policy.js` as confirmed solid Solar System bodies. Gas/ice giants, unconfirmed exoplanets and fictional worlds have orbital viewing only. Dense landing-region geometry belongs to one closed spherical mesh; there is no separate finite terrain floor. No generative-image service was used for these changes.
