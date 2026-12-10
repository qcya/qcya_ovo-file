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

## Sun and surface bases

The Sun uses a procedural photospheric sphere, limb darkening, granulation, and illustrative dark spots. These are fixed-seed visual features, not real-time solar observations. Background: [NASA Sunspots](https://science.nasa.gov/sun/sunspots/) and [NASA The Sun](https://www.nasa.gov/image-article/sun/).

Surface bases and local terrain detail are explicitly fictional future infrastructure. They appear only on catalog entries approved by `landing-policy.js` as confirmed solid Solar System bodies. Gas/ice giants, unconfirmed exoplanets and fictional worlds have orbital viewing only. Dense landing-region geometry belongs to one closed spherical mesh; there is no separate finite terrain floor. No generative-image service was used for these changes.
