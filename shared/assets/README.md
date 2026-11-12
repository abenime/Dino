# Original pixel artwork

All SVG files in this directory were drawn for Dino from integer-aligned geometric primitives. They are original project assets released under the repository's MIT License. They do not copy sprites, silhouettes, level layouts, or animation frames from Chrome Dino or another game. Dinosaur species names and common anatomical traits are factual subject matter.

## Asset families

### Themes

- **Haunted Graveyard:** moon, fog, crooked stones, cross marker, and bare tree in violet neutrals.
- **Cursed Jungle:** mirrored leaf masses, hooked vines, watching eyes, and dark water in layered greens.
- **Meteor Wasteland:** diagonal meteor, fire trail, red ridge, rocks, and crater.
- **Fossil Laboratory:** illuminated specimen case, articulated bones, tiled bench, and instrument panel.
- **Midnight Museum:** columns, opposing spotlights, elevated skeleton, and violet floor markers.

### Dinosaurs

The eight dinosaur files use distinct proportions and identifying silhouettes: Tyrannosaurus has a large jaw and small arms; Triceratops has a frill and three horns; Velociraptor has a lean tail and raised sickle claw; Stegosaurus has plates and tail spikes; Ankylosaurus has armor and a club; Spinosaurus has a tall sail and long snout; Parasaurolophus has a swept crest; Brachiosaurus has an elevated neck and pillar legs.

## Safety and rendering contract

- SVG 1.1-compatible declarative markup only.
- No scripts, event attributes, CSS, animation, `foreignObject`, links, external references, embedded raster data, or reusable external symbols.
- Integer view boxes and integer geometry with `shape-rendering="crispEdges"`.
- Only simple filled rectangles and polygons; clients should still decode SVG through their image pipeline rather than host it as an active browser document.
- Transparent dinosaur backgrounds and self-contained theme scenes.

`npm run check:assets` enforces these source rules, required filenames, compact file size, accessibility titles/descriptions, and distinct content hashes. Color contrast in application controls is governed by native theme tokens rather than decorative scene artwork.

## Modification provenance

A contributor changing an asset should record original authorship in the pull request, avoid tracing third-party artwork, retain the safety contract, and add screenshots showing nearest-neighbor rendering at 1x and a larger integer scale. Generated or third-party assets require separate license and provenance documentation before inclusion.
