// Planting rules: what grows in each ecosystem, how thick, how it clumps. Shares are estimates, not survey data.
// sizes in meters, colors as they look from above in full sun (sRGB)
export const TYPES = [
  // kind of model, crown width, height (times the width), two end colors, most plants per square meter anywhere, clumping [chance, how many, spread]
  // by = plants that keep to a set distance from water: [first, thickest from, thickest to, last], counted in belts of the stream (a belt is about 10 m each side of a gully, 20 of a creek, 58 of the biggest);
  // then plants per square meter, the smallest stream they need (0..1), and how much they fill old channels
  // trees and shrubs: crown = [where leaves begin, how far limbs reach, how open, size of a limb's foliage], leaf = size of a spray of leaves in meters
  { id: 'coast live oak', kind: 'tree', big: 1, dia: [7, 16], h: [.56, .70], crown: [.04, .66, .06, .43], leaf: .11, bark: [92, 86, 78], a: [52, 67, 49], b: [78, 91, 65], max: .013, clump: [.5, 2.5, 11], zone: { 2: .00002, 3: .0014, 4: .0003, 5: .000006, 6: .00004, 7: .00003, 8: .00012, 9: .0005, 12: .0125, 22: .0002, 24: .0003, 25: .0008, 27: .00015, 28: .0002, 31: .0006 }, by: [.15, .40, .95, 1.3, .008, .10] },
  { id: 'bay laurel', kind: 'tree', big: 1, dia: [5, 11], h: [.95, 1.3], crown: [.04, .54, .06, .40], leaf: .10, bark: [84, 78, 70], a: [58, 74, 48], b: [84, 98, 62], max: .010, clump: [.7, 5, 8], zone: { 3: .0012, 9: .00012, 12: .0095, 23: .0006, 25: .002 }, by: [.1, .25, .85, 1.15, .006, .10] },
  { id: 'willow', kind: 'tree', low: 1, big: 1, dia: [2.6, 7], h: [.75, 1.05], crown: [.05, .66, .30, .34], leaf: .085, bark: [104, 96, 84], a: [78, 94, 68], b: [106, 119, 90], max: .03, clump: [.8, 6, 5], zone: { 3: .021, 18: .0002, 23: .008 }, by: [-1, 0, .22, .42, .05, .12, .8] },
  { id: 'valley oak', kind: 'tree', big: 1, dia: [12, 23], h: [.66, .86], crown: [.22, .80, .24, .31], leaf: .115, bark: [116, 110, 100], a: [64, 78, 52], b: [86, 98, 68], max: .003, clump: [.35, 2, 16], zone: { 4: .0007, 22: .0013, 23: .0008, 32: .00003 }, by: [.45, .8, 1.7, 2.9, .0026, .36] },
  { id: 'blue oak', kind: 'tree', big: 1, dia: [5, 11], h: [.68, .92], crown: [.24, .70, .22, .35], leaf: .095, bark: [138, 134, 126], a: [80, 92, 72], b: [104, 114, 90], max: .008, clump: [.6, 4, 9], zone: { 8: .00006, 31: .0095 } },
  { id: 'gray pine', kind: 'tree', big: 1, airy: 1, dia: [5, 9], h: [1.6, 2.2], crown: [.30, .62, .55, .26], leaf: .11, bark: [96, 86, 76], a: [106, 120, 104], b: [130, 140, 122], max: .001, clump: [.4, 2, 12], zone: { 27: .00025, 31: .0008 } },
  { id: 'sycamore, cottonwood', kind: 'tree', big: 1, dia: [8, 15], h: [1.1, 1.45], crown: [.16, .70, .22, .31], leaf: .13, bark: [190, 184, 170], a: [80, 97, 62], b: [108, 121, 84], max: .008, clump: [.6, 4, 9], zone: { 23: .0068 }, by: [.08, .22, .60, .85, .0085, .42] },
  { id: 'redwood', kind: 'tree', big: 1, cone: 1, dia: [7, 13], h: [3.5, 4.6], crown: [.2, .7, .1, .3], leaf: .16, bark: [98, 78, 68], a: [50, 68, 46], b: [74, 90, 58], max: .013, clump: [.7, 6, 7], zone: { 25: .0085 } },
  { id: 'black oak', kind: 'tree', big: 1, dia: [7, 14], h: [.78, 1.02], crown: [.18, .72, .20, .34], leaf: .125, bark: [78, 72, 66], a: [80, 100, 58], b: [106, 122, 76], max: .004, clump: [.6, 4, 10], zone: { 12: .0012, 25: .0003, 31: .0005 } },
  { id: 'interior live oak', kind: 'tree', big: 1, dia: [4, 9], h: [.68, .9], crown: [.06, .64, .10, .40], leaf: .085, bark: [98, 94, 88], a: [58, 72, 48], b: [82, 94, 66], max: .004, clump: [.6, 3, 7], zone: { 24: .0002, 27: .0004, 31: .0014 } },
  { id: 'buckeye', kind: 'tree', big: 1, dia: [4, 9], h: [.68, .88], crown: [.08, .66, .14, .40], leaf: .13, bark: [158, 152, 142], a: [86, 108, 64], b: [112, 130, 84], max: .004, clump: [.6, 3, 8], zone: { 3: .0014, 9: .00008, 12: .0011, 23: .0006, 31: .0007 }, by: [.2, .4, 1.0, 1.4, .0022, .10] },
  { id: 'madrone', kind: 'tree', big: 1, dia: [5, 10], h: [.98, 1.35], crown: [.24, .66, .28, .33], leaf: .115, bark: [152, 86, 60], a: [82, 102, 62], b: [110, 126, 84], max: .004, clump: [.5, 3, 9], zone: { 12: .0009, 25: .0009 } },
  { id: 'alder, box elder, maple', kind: 'tree', big: 1, dia: [4.5, 9], h: [1.2, 1.6], crown: [.14, .62, .20, .32], leaf: .115, bark: [150, 146, 136], a: [72, 94, 54], b: [98, 116, 74], max: .006, clump: [.7, 5, 7], zone: { 3: .0035, 12: .0003, 23: .0028, 25: .0008 }, by: [0, .05, .32, .55, .011, .32] },
  { id: 'standing dead tree', kind: 'tree', big: 1, dia: [5, 11], h: [.7, 1.0], crown: [.24, .62, .96, .22], leaf: .06, bark: [138, 132, 122], a: [112, 106, 96], b: [134, 128, 116], max: .0003, clump: [0, 1, 1], zone: { 3: .0002, 12: .00026, 22: .00003, 23: .00024, 25: .0002, 27: .00004, 31: .00018 } },
  { id: 'coyote brush', kind: 'shrub', big: 1, dia: [.9, 2.8], h: [.50, .75], crown: [0, .58, .08, .44], leaf: .032, bark: [96, 86, 74], a: [76, 92, 60], b: [102, 114, 82], dry: [106, 92, 70], max: 1.1, clump: [.5, 5, 3.2], mul: { 1: 0, 2: .25, 13: 0, 18: 0, 15: .1, 28: 1.9 } },
  { id: 'sagebrush', kind: 'shrub', big: 1, dia: [.6, 1.7], h: [.6, .85], crown: [0, .60, .16, .40], leaf: .026, bark: [120, 110, 98], a: [94, 106, 92], b: [120, 130, 116], dry: [118, 108, 94], max: .9, clump: [.6, 6, 2.6] },
  { id: 'chamise', kind: 'shrub', big: 1, dia: [1.1, 2.9], h: [.6, .9], crown: [0, .62, .10, .42], leaf: .034, bark: [104, 88, 76], a: [68, 80, 50], b: [96, 100, 66], dry: [108, 80, 58], max: 1.2, clump: [.5, 6, 2.8] },
  { id: 'manzanita', kind: 'shrub', big: 1, dia: [1.3, 3.6], h: [.6, .85], crown: [.18, .70, .28, .34], leaf: .046, bark: [116, 62, 48], a: [92, 110, 88], b: [120, 132, 110], dry: [112, 90, 72], max: .8, clump: [.6, 5, 3.4] },
  // only = the ecosystems it grows in, and how much of the patch's share there; bloom = [color, share of the leaf sprays in flower or red new leaf]
  { id: 'toyon', kind: 'shrub', big: 1, dia: [1.6, 4], h: [.75, 1.0], crown: [.02, .62, .10, .42], leaf: .046, bark: [112, 102, 92], a: [60, 78, 46], b: [84, 100, 62], max: .3, clump: [.3, 2, 3], only: { 9: 1, 12: 1, 23: .6, 24: .5, 27: 1, 28: 1, 31: .7 } },
  { id: 'ceanothus', kind: 'shrub', big: 1, dia: [1.1, 2.9], h: [.6, .9], crown: [.02, .64, .14, .40], leaf: .034, bark: [104, 98, 88], a: [72, 88, 58], b: [94, 108, 76], bloom: [[142, 150, 196], .42], dry: [96, 84, 62], max: .5, clump: [.7, 7, 3], only: { 27: 1, 28: .3 } },
  { id: 'black sage, monkeyflower', kind: 'shrub', big: 1, dia: [.6, 1.6], h: [.6, .85], crown: [0, .60, .16, .40], leaf: .030, bark: [116, 104, 90], a: [84, 98, 72], b: [108, 120, 92], bloom: [[216, 146, 78], .10], dry: [112, 90, 70], max: .7, clump: [.6, 5, 2.6], only: { 7: .7, 8: .5, 9: .6, 10: 1, 11: .4, 27: 1, 28: 1, 31: .6 } },
  { id: 'poison oak', kind: 'shrub', big: 1, dia: [.7, 2.3], h: [.5, .8], crown: [0, .62, .20, .38], leaf: .050, bark: [110, 98, 84], a: [80, 102, 58], b: [102, 112, 72], bloom: [[142, 80, 58], .30], dry: [132, 74, 52], max: .5, clump: [.75, 6, 2.6], only: { 3: 1, 4: .3, 8: .5, 9: 1, 12: 1, 23: 1, 24: .6, 27: .5, 28: 1, 31: 1 }, by: [.2, .4, 1.0, 1.3, .035, .1] },
  { id: 'blackberry, wild rose', kind: 'shrub', big: 1, dia: [1, 3], h: [.34, .55], crown: [0, .66, .16, .40], leaf: .044, bark: [104, 84, 70], a: [70, 92, 56], b: [96, 114, 76], dry: [112, 78, 58], max: .7, clump: [.8, 8, 2.4], by: [.05, .18, .7, 1.0, .10, .2, .3] },
  { id: 'gumplant', kind: 'shrub', big: 1, dia: [.4, 1.0], h: [.55, .8], crown: [0, .62, .20, .38], leaf: .030, bark: [116, 104, 86], a: [84, 104, 70], b: [108, 122, 88], bloom: [[216, 180, 60], .07], dry: [108, 86, 62], max: .5, clump: [.7, 5, 1.8], only: { 13: 1, 19: 1 } },
  { id: 'buckwheat, goldenbush', kind: 'shrub', big: 1, dia: [.4, 1.1], h: [.45, .65], crown: [0, .60, .24, .38], leaf: .024, bark: [124, 112, 98], a: [102, 114, 98], b: [126, 134, 118], bloom: [[222, 212, 196], .10], dry: [128, 88, 66], max: .6, clump: [.6, 5, 2], only: { 7: .5, 10: 1, 11: 1, 24: 2.2, 27: .5, 28: .6, 31: .4 } },
  { id: 'blue elderberry', kind: 'shrub', big: 1, dia: [1.8, 4.6], h: [.75, 1.0], crown: [.04, .66, .20, .38], leaf: .058, bark: [128, 118, 104], a: [84, 108, 74], b: [108, 126, 94], bloom: [[220, 214, 190], .16], max: .1, clump: [.4, 2, 4], only: { 3: 1, 4: .4, 9: .4, 12: .5, 23: 1.2, 24: 1.4 }, by: [.3, .5, 1.1, 1.5, .0035, .15] },
  { id: 'hazelnut, ocean spray, huckleberry', kind: 'shrub', big: 1, dia: [1.1, 2.9], h: [.75, 1.05], crown: [.03, .66, .22, .38], leaf: .046, bark: [104, 92, 80], a: [68, 92, 52], b: [94, 114, 72], bloom: [[196, 186, 164], .07], max: .4, clump: [.7, 5, 3], only: { 9: .5, 12: .8, 25: 1.6 } },
  { id: 'scrub oak, chaparral pea', kind: 'shrub', big: 1, dia: [1.3, 3.4], h: [.6, .85], crown: [.02, .64, .14, .40], leaf: .040, bark: [128, 122, 112], a: [76, 90, 66], b: [98, 110, 86], dry: [104, 90, 66], max: .4, clump: [.7, 6, 3.4], only: { 27: 1, 10: .3 } },
  { id: 'iodine bush', kind: 'shrub', big: 1, dia: [.5, 1.6], h: [.45, .65], crown: [0, .62, .22, .36], leaf: .022, bark: [96, 84, 72], a: [84, 96, 78], b: [104, 110, 92], dry: [116, 78, 66], max: .4, clump: [.7, 6, 2.6], only: { 21: 1 } },
  // grasses and the like: lean = [inner, outer blades], bow = how far a blade curves over, w = half width of a blade in meters, old = share of last year's gray blades, stalk = [share, color of the seed heads]
  { id: 'sedge', kind: 'blade', dia: [.5, 1.1], h: [.45, .62], a: [72, 88, 56], b: [92, 106, 68], lean: [.2, .9], bow: 1.0, w: .0040, old: .03, stalk: [.06, [92, 74, 58]], max: 1.8, clump: [.6, 5, 1.5] },
  { id: 'creeping wild rye', kind: 'blade', dia: [.4, .95], h: [.75, 1.05], a: [88, 106, 84], b: [110, 126, 102], lean: [.05, .55], bow: .55, w: .0048, base: .6, old: .03, stalk: [.10, [128, 126, 106]], max: 3, clump: [.75, 9, 1.7] },
  { id: 'rush', kind: 'blade', dia: [.35, .85], h: [.8, 1.05], a: [72, 90, 66], b: [92, 106, 78], lean: [.04, .60], bow: .12, w: .0028, old: .05, tip: 1, stalk: [.14, [96, 80, 62]], max: 2.8, clump: [.7, 7, 1.2] },
  // the big round clumps of wet ground, Pacific rush and spreading rush: stiff gray-green stems, last year's brown ones hanging around the foot (skirt)
  { id: 'Pacific rush, spreading rush', kind: 'blade', skirt: 1, dia: [.8, 1.9], h: [.55, .74], a: [76, 96, 80], b: [100, 117, 100], lean: [.04, 1.02], bow: .34, w: .0056, base: .44, old: .30, tip: 1, stalk: [.12, [104, 84, 62]], max: 1.2, clump: [.7, 5, 2.4], only: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 12: .3, 18: .7, 19: .5, 20: .4, 21: .4, 23: .8 } },
  // big arching tufts of shady slopes and oak woods
  { id: 'California fescue', kind: 'blade', skirt: 1, dia: [.75, 1.6], h: [.52, .72], a: [84, 106, 88], b: [110, 128, 110], lean: [.08, 1.08], bow: 1.05, w: .0048, base: .4, old: .14, stalk: [.20, [146, 126, 122]], max: 1, clump: [.6, 4, 2.2], only: { 3: .5, 8: .6, 9: 1, 12: 1, 23: .6, 25: .6, 28: .5, 31: .8 } },
  { id: 'meadow barley, hairgrass', kind: 'blade', dia: [.22, .6], h: [.75, 1.05], a: [84, 108, 74], b: [108, 126, 94], lean: [.05, .7], bow: .7, w: .0030, old: .03, stalk: [.26, [134, 116, 124]], max: 3, clump: [.7, 7, 1.3], only: { 1: 1, 2: 1, 4: .5, 5: .6, 6: .25, 20: .6, 21: .3 } },
  { id: 'spikerush, toad rush', kind: 'blade', dia: [.2, .6], h: [.42, .66], a: [78, 91, 71], b: [98, 110, 88], lean: [.03, .5], bow: .15, w: .0024, base: .85, old: .03, tip: 1, stalk: [.3, [102, 80, 58]], max: 6, clump: [.8, 12, 1.1], only: { 1: 1, 2: 1, 3: .5, 4: 1, 5: 1, 6: 1, 18: 1, 19: .4, 20: 1, 21: .6 } },
  { id: 'purple needlegrass', kind: 'blade', dia: [.32, .88], h: [.55, .80], a: [82, 100, 72], b: [106, 122, 92], lean: [.08, .85], bow: 1.0, w: .0030, old: .05, stalk: [.13, [132, 110, 116]], max: 2.6, clump: [.55, 4, 1.3], mul: { 1: 0, 13: 0, 15: 0, 17: 0, 18: 0, 19: 0, 21: .3 } },
  { id: 'fescue', kind: 'blade', dia: [.38, 1.05], h: [.42, .62], a: [96, 112, 98], b: [122, 136, 122], lean: [.1, 1.05], bow: 1.15, w: .0024, old: .03, stalk: [.05, [140, 136, 122]], room: 0.28, max: 2.2, clump: [.6, 5, 1.4] },
  // coast: 1 = grows near the bay and fades out inland, -1 = the other way round
  { id: 'California oatgrass', kind: 'blade', dia: [.3, .75], h: [.36, .52], a: [80, 102, 66], b: [106, 122, 88], lean: [.2, 1.15], bow: .9, w: .0032, old: .03, stalk: [.05, [126, 122, 104]], coast: 1, max: 2.2, clump: [.6, 5, 1.3], mul: { 1: 0, 13: 0, 15: 0, 18: 0, 19: 0, 20: .2, 21: 0 } },
  { id: 'melic, bluegrass, junegrass', kind: 'blade', dia: [.2, .55], h: [.75, 1.1], a: [92, 108, 88], b: [116, 130, 108], lean: [.05, .6], bow: .8, w: .0024, old: .04, stalk: [.16, [138, 126, 124]], coast: -1, max: 2.2, clump: [.6, 4, 1.2], mul: { 1: 0, 2: 0, 13: 0, 15: 0, 18: 0, 19: 0, 21: 0 } },
  { id: 'blue wild rye', kind: 'blade', dia: [.35, .85], h: [.95, 1.3], a: [86, 108, 82], b: [110, 128, 100], lean: [.05, .55], bow: .9, w: .0050, old: .03, stalk: [.12, [124, 128, 106]], max: 1.4, clump: [.6, 4, 1.6], only: { 3: 1, 4: .4, 8: .4, 9: 1, 12: 1, 22: .8, 23: 1, 25: .3, 28: .4, 31: 1 } },
  { id: 'low herbs', kind: 'blade', small: 1, dia: [.2, .6], h: [.20, .36], a: [84, 104, 68], b: [108, 124, 88], lean: [.5, 1.3], bow: .4, w: .009, leafy: 1, old: .01, max: 3.4, clump: [.75, 10, .9] },
  { id: 'fern', kind: 'blade', dia: [.6, 1.3], h: [.5, .7], a: [72, 94, 52], b: [100, 116, 64], dry: [122, 80, 52], lean: [.25, 1.1], bow: .9, w: .030, leafy: 1, old: .02, room: 0.3, max: 2.4, clump: [.75, 8, 1.6] },
  { id: 'pickleweed', kind: 'blade', dia: [1.0, 2.2], h: [.24, .38], a: [82, 98, 70], b: [106, 103, 84], dry: [88, 74, 64], lean: [.15, 1.25], bow: -.25, w: .0115, leafy: 1, old: .03, base: 1, room: 0.12, max: 8, clump: [.5, 6, 1.6] },
  { id: 'cordgrass', kind: 'blade', reed: 2, dia: [.6, 1.4], h: [.6, 1.05], a: [80, 100, 68], b: [106, 122, 86], dry: [114, 98, 78], lean: [.04, .42], bow: .55, w: .0075, base: 1, old: .08, room: 0.15, max: 6.5, clump: [.75, 12, 1.5] },
  // reeds: h = true height in meters; 1 = round stems straight up from the whole footprint, 2 = flat upright leaves; head = [from, to, half width] of the brown spike on its stalk
  { id: 'tule', kind: 'blade', reed: 1, dia: [1.1, 2.6], h: [2.1, 3.1], a: [62, 80, 54], b: [94, 105, 72], dry: [104, 88, 70], lean: [.03, .30], bow: .16, w: .0085, old: .14, base: 1, tip: 1, stalk: [.22, [82, 72, 60]], room: 0.11, max: 3.6, clump: [.8, 9, 2.4] },
  { id: 'bulrush', kind: 'blade', reed: 1, dia: [.6, 1.5], h: [1.0, 1.6], a: [80, 98, 66], b: [106, 120, 86], dry: [112, 94, 76], lean: [.04, .36], bow: .25, w: .0062, old: .10, base: 1, tip: 1, stalk: [.22, [78, 66, 56]], room: 0.15, max: 4.5, clump: [.8, 9, 1.8], only: { 3: .15, 18: .35, 19: 1.5, 23: .15 } },
  { id: 'alkali heath, jaumea', kind: 'blade', small: 1, dia: [.3, .9], h: [.16, .26], a: [92, 108, 80], b: [118, 122, 98], lean: [.5, 1.3], bow: .3, w: .0075, leafy: 1, old: .02, max: 3, clump: [.8, 12, 1.2], only: { 13: 1, 19: 1, 21: 1 } },
  { id: 'saltgrass', kind: 'blade', dia: [.3, .8], h: [.30, .45], a: [98, 114, 92], b: [122, 132, 112], lean: [.1, 1.0], bow: .3, w: .0034, base: .85, old: .05, max: 6, clump: [.75, 12, 1.4] },
  { id: 'cattail', kind: 'blade', reed: 2, dia: [1.0, 2.3], h: [1.8, 2.6], a: [78, 98, 68], b: [108, 124, 90], dry: [116, 98, 78], lean: [.02, .26], bow: .42, w: .015, base: 1, old: .12, stalk: [.03, [46, 38, 34]], head: [.79, .92, .0095], room: 0.05, max: 3.6, clump: [.8, 9, 2.2], only: { 3: .3, 18: 1, 19: .35, 23: .3 } },
  // wildflowers: r = half width of one blossom in meters, heads = blossoms on a plant close up, lf = color of the leaves, dome = blossoms held over a mound of leaves, or spikes
  { id: 'poppy', kind: 'flower', small: 1, fl: 0, dia: [.22, .55], h: [.55, .75], r: .023, heads: 15, petals: 4, lf: [110, 126, 108], a: [226, 112, 18], b: [238, 146, 34], max: 13, clump: [.85, 22, 1.5] },
  { id: 'goldfields, buttercup', kind: 'flower', small: 1, fl: 1, dia: [.25, .6], h: [.26, .40], r: .010, heads: 60, petals: 5, lf: [92, 110, 74], a: [222, 178, 36], b: [232, 198, 62], max: 13, clump: [.85, 26, 1.2] },
  { id: 'lupine, blue-eyed grass', kind: 'flower', small: 1, fl: 2, spike: 1, dia: [.22, .6], h: [.75, 1.0], r: .012, heads: 90, petals: 3, lf: [96, 116, 88], a: [78, 74, 172], b: [112, 98, 190], tip: [206, 200, 226], max: 13, clump: [.85, 18, 1.6] },
  { id: 'popcorn flower, yarrow', kind: 'flower', small: 1, fl: 3, dia: [.2, .55], h: [.5, .7], r: .0115, heads: 50, petals: 5, lf: [100, 118, 90], a: [224, 220, 206], b: [236, 232, 222], max: 11, clump: [.85, 18, 1.3] },
  { id: 'owl\'s clover, checkerbloom', kind: 'flower', small: 1, fl: 4, spike: 1, dia: [.2, .5], h: [.6, .8], r: .011, heads: 80, petals: 3, lf: [96, 108, 80], a: [176, 78, 132], b: [204, 116, 160], tip: [232, 214, 220], max: 13, clump: [.85, 16, 1.4] },
  { id: 'downingia', kind: 'flower', small: 1, fl: 5, dia: [.2, .5], h: [.34, .5], r: .0105, heads: 60, petals: 5, lf: [90, 112, 74], a: [96, 98, 186], b: [142, 140, 208], max: 13, clump: [.85, 24, 1.1] },
];
// ---- the cycle of each plant. MONTH sets the time of year for the whole map (4.5 = mid April); every kind follows its own calendar
export const MONTH = 4.5;
// leaf: [buds open, full leaf, turns, bare] in months, turn: color before the leaves drop. bloom: [first, best, last]. rest: [starts, deepest, green again], dry season of evergreen grasses: more gray blades, never gold
// age: [share of young plants, share of the oldest]
export const YEAR = {
  'willow': { leaf: [2.3, 3.4, 10.5, 12], turn: [128, 124, 82] }, 'valley oak': { leaf: [2.8, 4.1, 10.5, 12], turn: [122, 104, 76] }, 'blue oak': { leaf: [2.8, 4, 9.5, 11.5], turn: [120, 108, 82] }, 'black oak': { leaf: [3, 4.3, 10, 11.8], turn: [132, 104, 70] },
  'sycamore, cottonwood': { leaf: [2.6, 4, 10, 12], turn: [132, 116, 76] }, 'alder, box elder, maple': { leaf: [2.4, 3.8, 10, 12], turn: [122, 114, 72] }, 'buckeye': { leaf: [1.8, 2.8, 6.8, 8.2], turn: [118, 92, 68] }, 'poison oak': { leaf: [2.2, 3.2, 7.5, 10], turn: [150, 70, 52] },
  'ceanothus': { bloom: [2.3, 4, 5.8] }, 'black sage, monkeyflower': { bloom: [3, 5, 8] }, 'blue elderberry': { leaf: [2, 3.2, 10, 11.6], turn: [126, 116, 74], bloom: [3.6, 5.5, 8] }, 'hazelnut, ocean spray, huckleberry': { leaf: [2.2, 3.3, 10, 11.8], turn: [130, 116, 70], bloom: [4.4, 6, 8] }, 'downingia': { bloom: [2.8, 4.5, 6] },
  'Pacific rush, spreading rush': { rest: [8, 10.5, 13] }, 'California fescue': { rest: [7, 9.5, 12] }, 'meadow barley, hairgrass': { rest: [6, 8.8, 11.5] }, 'spikerush, toad rush': { rest: [6, 8.8, 12] },
  'gumplant': { bloom: [5.5, 8, 11] }, 'buckwheat, goldenbush': { bloom: [5.5, 8, 10.8] },
  'poppy': { bloom: [2, 4.3, 9] }, 'goldfields, buttercup': { bloom: [2, 4.2, 6] }, 'lupine, blue-eyed grass': { bloom: [2.4, 4.5, 7] }, 'popcorn flower, yarrow': { bloom: [2, 4.4, 8] }, 'owl\'s clover, checkerbloom': { bloom: [2.6, 4.6, 6.4] },
  'purple needlegrass': { rest: [6, 9, 11.5] }, 'fescue': { rest: [6.5, 9, 11.5] }, 'California oatgrass': { rest: [6.5, 9, 11.5] }, 'melic, bluegrass, junegrass': { rest: [5.5, 8.5, 11.5] }, 'creeping wild rye': { rest: [7.5, 9.8, 12] }, 'blue wild rye': { rest: [6.5, 9, 11.5] }, 'low herbs': { rest: [5.5, 8.5, 11.5] }, 'tule': { rest: [10, 12, 14.5] }, 'bulrush': { rest: [10, 12, 14.5] }, 'cattail': { rest: [10, 12, 14.5] },
};
const TREE_AGE = [.24, .10], GRAY = [120, 115, 104], TWIG = [84, 76, 68], TWIG2 = [106, 98, 88]; // bare twigs
{ const up = (m, a, b) => Math.min(1, Math.max(0, (m - a) / (b - a))), mx = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (const T of TYPES) { const Y = YEAR[T.id] || {}, m = MONTH;
    if (Y.leaf) { const [a, b, c, d] = Y.leaf, on = up(m, a, b) * (1 - up(m, c, d)), tn = up(m, c - .6, (c + d) / 2); T.a = mx(mx(T.a, Y.turn, tn * .9), TWIG, 1 - on); T.b = mx(mx(T.b, Y.turn, tn * .9), TWIG2, 1 - on); T.leaf *= .30 + .70 * on; T.crown = [...T.crown]; T.crown[2] += (.95 - T.crown[2]) * (1 - on); }
    if (Y.bloom) { const [a, b, c] = Y.bloom, k = Math.sqrt(m < b ? up(m, a, b) : 1 - up(m, b, c)); if (T.kind === 'flower') { T.max *= k; T.a = mx(T.lf, T.a, k > 0 ? 1 : 0); } else T.bloom = [T.bloom[0], T.bloom[1] * k]; }
    if (Y.rest) { const [a, b, c] = Y.rest, q = m < a && m + 12 <= c ? m + 12 : m, k = q < b ? up(q, a, b) : 1 - up(q, b, c); T.old = (T.old || 0) + .35 * k; T.a = mx(T.a, GRAY, .45 * k); T.b = mx(T.b, GRAY, .45 * k); }
    if (T.kind === 'tree') { T.age = T.age || TREE_AGE; const sap = Math.min(1.8, T.dia[0] * .5); T.adult = (T.dia[0] - sap) / (T.dia[1] - sap); T.dia = [sap, T.dia[1]]; } } }
// what a plant looks like brown: its own color if it has one, else a dull earth brown of about its own lightness, never straw
for (const T of TYPES) if (T.kind !== 'tree' && T.kind !== 'stone') { const y = (T.a.reduce((v, c, i) => v + c * [.3, .59, .11][i], 0) + T.b.reduce((v, c, i) => v + c * [.3, .59, .11][i], 0)) / 2; T.dry ??= T.kind === 'flower' ? null : [1.10 * y, .90 * y, .70 * y]; }
const I = Object.fromEntries(TYPES.map((t, i) => [t.id, i])), mix = o => { const a = new Float32Array(TYPES.length); for (const k in o) a[I[k]] = o[k]; return a; };
TYPES[I['low herbs']].free = 1; // grows in every gap
// plant patches: plants per square meter where the ground is full, size of a patch, and how the soil under it looks
export const PATCH = [
  { id: 'open dirt', size: 60, soil: 1.07, plants: mix({ 'purple needlegrass': 1.6, 'California oatgrass': .5, 'melic, bluegrass, junegrass': .6, 'low herbs': 2.2, 'coyote brush': .012 }) },
  { id: 'bunchgrass', size: 48, soil: 1, plants: mix({ 'purple needlegrass': 4.2, 'California oatgrass': 1.8, 'melic, bluegrass, junegrass': 1.6, 'fescue': .5, 'low herbs': .7, 'coyote brush': .024 }) },
  { id: 'shrubs', size: 40, soil: .97, plants: mix({ 'blue elderberry': .008, 'hazelnut, ocean spray, huckleberry': .03, 'coyote brush': .42, 'poison oak': .16, 'black sage, monkeyflower': .13, 'toyon': .025, 'purple needlegrass': .5, 'low herbs': .6 }) },
  { id: 'sedge', size: 42, soil: .9, plants: mix({ 'Pacific rush, spreading rush': .08, 'meadow barley, hairgrass': .5, 'sedge': 2.3, 'rush': .25, 'low herbs': .3 }) },
  { id: 'rush', size: 32, soil: .9, plants: mix({ 'Pacific rush, spreading rush': .10, 'rush': 4.2, 'sedge': .2, 'low herbs': .5 }) },
  { id: 'creeping wild rye', size: 55, soil: .95, plants: mix({ 'meadow barley, hairgrass': .8, 'Pacific rush, spreading rush': .03, 'creeping wild rye': 5, 'low herbs': .5, 'rush': .08 }) },
  { id: 'low herbs', size: 36, soil: .97, plants: mix({ 'low herbs': 5, 'purple needlegrass': .25, 'coyote brush': .009 }) },
  { id: 'fescue', size: 38, soil: .97, plants: mix({ 'California fescue': .14, 'fescue': 4.0, 'blue wild rye': .6, 'purple needlegrass': .5, 'low herbs': .8, 'fern': .06 }) },
  { id: 'gray shrubs', size: 44, soil: 1.02, plants: mix({ 'iodine bush': .06, 'sagebrush': .44, 'black sage, monkeyflower': .12, 'buckwheat, goldenbush': .12, 'purple needlegrass': 1.2, 'melic, bluegrass, junegrass': .7, 'low herbs': 1.6, 'coyote brush': .01 }) },
  { id: 'ferns', size: 30, soil: .9, plants: mix({ 'fern': 2.2, 'blackberry, wild rose': .10, 'poison oak': .06, 'low herbs': .7, 'coyote brush': .03 }) },
  { id: 'pickleweed', size: 60, soil: .95, plants: mix({ 'pickleweed': 9.0, 'alkali heath, jaumea': 1.2, 'gumplant': .03, 'low herbs': .2 }) },
  { id: 'cordgrass', size: 62, soil: .9, plants: mix({ 'cordgrass': 7.5, 'pickleweed': .5 }) },
  { id: 'tules', size: 90, soil: .85, plants: mix({ 'tule': 4.2, 'cattail': 3.6, 'bulrush': 1.6 }) },
  { id: 'leaf litter', size: 34, soil: .84, plants: mix({ 'California fescue': .09, 'hazelnut, ocean spray, huckleberry': .035, 'blue elderberry': .003, 'fern': .3, 'poison oak': .06, 'blackberry, wild rose': .04, 'toyon': .012, 'blue wild rye': .35, 'low herbs': .35, 'creeping wild rye': .2, 'coyote brush': .01 }) },
  { id: 'chamise', size: 70, soil: .94, plants: mix({ 'scrub oak, chaparral pea': .05, 'chamise': 1.0, 'ceanothus': .06, 'manzanita': .05, 'toyon': .015, 'buckwheat, goldenbush': .06, 'purple needlegrass': .15, 'low herbs': .3 }) },
  { id: 'manzanita', size: 38, soil: .9, plants: mix({ 'scrub oak, chaparral pea': .12, 'manzanita': .55, 'ceanothus': .22, 'chamise': .12, 'toyon': .03, 'low herbs': .2 }) },
  { id: 'saltgrass', size: 40, soil: 1, plants: mix({ 'iodine bush': .02, 'saltgrass': 6.0, 'alkali heath, jaumea': 1.1, 'gumplant': .05, 'low herbs': .3 }) },
  { id: 'berry thicket', size: 26, soil: .9, plants: mix({ 'blue elderberry': .03, 'hazelnut, ocean spray, huckleberry': .06, 'blackberry, wild rose': .55, 'poison oak': .10, 'fern': .3, 'blue wild rye': .3, 'low herbs': .4 }) },
  { id: 'rush clumps', size: 34, soil: .88, plants: mix({ 'Pacific rush, spreading rush': .62, 'rush': .5, 'meadow barley, hairgrass': 1.3, 'spikerush, toad rush': 1.4, 'low herbs': 1.4 }) },
  { id: 'spikerush', size: 24, soil: .9, plants: mix({ 'spikerush, toad rush': 6.5, 'meadow barley, hairgrass': .8, 'Pacific rush, spreading rush': .03, 'low herbs': .6 }) },
  { id: 'big fescue', size: 30, soil: .92, plants: mix({ 'California fescue': .75, 'blue wild rye': .3, 'fern': .12, 'hazelnut, ocean spray, huckleberry': .03, 'low herbs': .8 }) },
];
export const FLOWERS = ['orange', 'yellow', 'blue', 'white', 'pink', 'violet'];
// the banks of streams. width: meters from water to top on the smallest and the biggest stream, grow: how fast it widens with the stream, tidal: how much of that in a marsh,
// steep: slope of the inside and the outside of a bend, raw: fresh dirt of the face against the dirt around it, wet: how dark the rim is, bare: share of plants missing on the face, outside: how much thinner willows stand on a cut bank
export const BANK = { width: [1.6, 10], grow: 1.1, tidal: 1, ragged: .35, steep: [.25, 1.1], raw: [1.42, 1.34, 1.24], silt: [122, 114, 103], mud: [43, 41, 39], wet: .5, bare: .85, outside: .7 };
// inside every patch plants stand in thicker and thinner spots 3 to 10 m wide: share of the usual thickness in the gaps and in the stands
export const GAPS = { thin: .07, thick: 1.72, edge: .38 };
// every kind also keeps to stands of its own inside a patch: their size in meters, how sharply they end (smaller = sharper), how strongly plants keep to them (0..1)
export const STANDS = { size: 21, edge: .2, mix: .9 };
// ecosystems by map number. share: how much of it each patch above covers. crack: dried, cracked clay
// wet: 1 = smooth mud, 2 = open water. The shares follow the patch list above; a short list means none of the rest
export const ZONES = {
  1: { id: 'wet meadow', share: [.10, 0, 0, .36, .16, .11, .06], full: 0.84, soil: [93, 83, 74], soil2: [82, 73, 66], crack: 0, flowers: [0, .3, .9, .4, .1] },
  2: { id: 'damp meadow', share: [.24, .06, .04, .09, .13, .32, .14], full: 0.76, soil: [100, 89, 80], soil2: [88, 78, 70], crack: .1, flowers: [0, .15, .8, .8, .9] },
  3: { id: 'creek edge', share: [.16, 0, .12, .04, .14, .24, .14, 0, 0, .14, 0, 0, 0, .08], full: .76, soil: [99, 88, 79], soil2: [88, 78, 70], crack: 0, flowers: [0, .18, .2, .3, .2] },
  4: { id: 'creek flat', share: [.144, .222, .081, 0, .03, .26, .18, 0, .052], full: 0.8, soil: [108, 96, 86], soil2: [95, 84, 76], crack: .05, flowers: [.4, .3, .8, .5, .5] },
  5: { id: 'claypan flat', share: [.288, .365, .072, 0, .03, 0, .18, 0, .09], full: 0.62, soil: [130, 116, 104], soil2: [117, 104, 94], crack: 1, flowers: [.35, .6, .45, .85, .4] },
  6: { id: 'dry clay flat', share: [.216, .394, .187, 0, 0, 0, .14, 0, .084], full: 0.8, soil: [120, 106, 96], soil2: [107, 95, 85], crack: .5, flowers: [1.0, .18, .8, .3, .45] },
  7: { id: 'sunny slope', share: [.288, .285, .042, 0, 0, 0, .07, 0, .325], full: 0.8, soil: [120, 106, 96], soil2: [107, 95, 86], crack: .2, flowers: [1.0, .36, .5, .2, .2] },
  8: { id: 'middle slope', share: [.187, .449, .085, 0, 0, 0, .15, 0.05, .119], full: 0.88, soil: [113, 100, 90], soil2: [100, 89, 80], crack: .15, flowers: [.9, .3, 1.0, .5, .4] },
  9: { id: 'shady slope', share: [.15, .16, .37, 0, 0, 0, .14, 0.16, .01, .19], full: .84, soil: [101, 90, 81], soil2: [90, 80, 72], crack: 0, flowers: [0, .12, .5, .5, .2] },
  10: { id: 'thin rocky ground', share: [.274, .213, .041, 0, 0, 0, .07, 0.02, .413], full: 0.74, soil: [120, 106, 96], soil2: [107, 95, 86], crack: 0, flowers: [.7, .3, .3, .4, .3] },
  11: { id: 'ridge top', share: [.36, .296, .048, 0, 0, 0, .13, 0, .186], full: 0.7, soil: [123, 109, 98], soil2: [111, 99, 89], crack: .05, flowers: [.7, .54, .6, .5, .2] },
  12: { id: 'oak and bay woods', share: [.12, .04, .1, 0, 0, .05, .09, 0.12, 0, .24, 0, 0, 0, .36], full: .66, soil: [96, 85, 77], soil2: [85, 75, 68], crack: 0, flowers: [0, 0, .15, .2, 0] },
  13: { id: 'salt marsh', share: [.16, 0, 0, 0, .05, 0, 0, 0, 0, 0, .48, .2, 0, 0, 0, 0, .13], full: .78, soil: [92, 82, 74], soil2: [82, 73, 66], crack: 0, flowers: [0, .06, 0, 0, 0] },
  14: { id: 'mudflat', share: [1], full: -9, soil: [122, 112, 102], soil2: [108, 100, 93], crack: 0, wet: 1, flowers: [0, 0, 0, 0, 0] },
  15: { id: 'beach', share: [.9, .1], full: .08, soil: [204, 187, 157], soil2: [186, 168, 138], crack: 0, flowers: [0, .06, 0, .1, .1] },
  16: { id: 'open water', share: [1], full: -9, soil: [84, 88, 82], soil2: [80, 84, 80], crack: 0, wet: 2, flowers: [0, 0, 0, 0, 0] },
  17: { id: 'salt pan', share: [1], full: -9, soil: [112, 107, 99], soil2: [94, 89, 83], crack: .3, flowers: [0, 0, 0, 0, 0] },
  18: { id: 'fresh marsh', share: [.03, 0, 0, .09, .10, 0, 0, 0, 0, 0, 0, 0, .78], full: .86, soil: [80, 71, 64], soil2: [73, 65, 58], crack: 0, flowers: [0, .12, 0, .1, 0] },
  19: { id: 'brackish marsh', share: [.04, 0, 0, 0, .08, 0, 0, 0, 0, 0, .17, 0, .48, 0, 0, 0, .23], full: .86, soil: [89, 79, 71], soil2: [79, 70, 63], crack: 0, flowers: [0, .09, 0, .05, 0] },
  20: { id: 'vernal pool fields', share: [.259, .28, .02, 0, .06, 0, .3, 0, .07], full: 0.6, soil: [124, 110, 99], soil2: [108, 96, 86], crack: 1, flowers: [.1, .6, .9, 1.0, .7, 1] },
  21: { id: 'alkali meadow', share: [.28, .04, 0, 0, .06, .04, .08, 0, 0, 0, .04, 0, 0, 0, 0, 0, .48], full: 0.68, soil: [155, 148, 137], soil2: [127, 121, 112], crack: .45, flowers: [0, .48, .15, .5, .1] },
  22: { id: 'valley oak savanna', share: [.158, .405, .052, 0, 0, .17, .15, 0.03, .065], full: 0.88, soil: [111, 99, 89], soil2: [98, 87, 78], crack: .1, flowers: [.8, .36, .9, .5, .5] },
  23: { id: 'riverside forest', share: [.14, 0, .08, .03, .08, .2, .1, 0.04, 0, .12, 0, 0, 0, .25], full: .76, soil: [103, 91, 82], soil2: [89, 79, 71], crack: 0, flowers: [0, .06, .1, .2, .1] },
  24: { id: 'sand dunes', share: [.5, .08, .08, 0, 0, 0, .09, 0, .25], full: .5, soil: [169, 157, 140], soil2: [151, 140, 125], crack: 0, flowers: [.8, .42, .35, .5, .3] },
  25: { id: 'redwood forest', share: [.06, 0, .03, 0, 0, 0, .05, 0.06, 0, .34, 0, 0, 0, .52], full: .7, soil: [89, 79, 71], soil2: [79, 70, 63], crack: 0, flowers: [0, 0, 0, .1, 0] },
  27: { id: 'chaparral', share: [.13, .02, .02, 0, 0, 0, .02, 0, .07, 0, 0, 0, 0, 0, .58, .16], full: .95, soil: [117, 104, 94], soil2: [104, 92, 83], crack: 0, flowers: [.2, .12, .2, .1, .1] },
  28: { id: 'coastal scrub', share: [.17, .11, .44, 0, 0, 0, .06, 0.08, .16, .06], full: .82, soil: [107, 95, 85], soil2: [95, 84, 76], crack: 0, flowers: [.4, .12, .5, .3, .2] },
  31: { id: 'blue oak woods', share: [.173, .447, .033, 0, 0, 0, .14, 0.09, .117, 0, 0, 0, 0, .06], full: 0.82, soil: [114, 101, 91], soil2: [101, 90, 81], crack: .05, flowers: [.6, .24, .9, .5, .4] },
  32: { id: 'loam flat', share: [.166, .436, .043, 0, 0, .08, .17, 0, .076], full: 0.84, soil: [115, 102, 92], soil2: [102, 91, 82], crack: .15, flowers: [1.0, .48, .9, .5, .5] },
};
// berry thickets, rush clumps, spikerush and big fescue, the last patches above
for (const [z, s] of [[3, .12], [4, .02], [12, .05], [19, .02], [23, .14], [25, .03]]) ZONES[z].share[17] = s;
for (const [z, a, b, c] of [[1, .32, .12, 0], [2, .11, .05, 0], [3, .10, .02, .03], [4, .025, .01, 0], [5, .012, .05, 0], [6, 0, .015, 0], [8, 0, 0, .025], [9, 0, 0, .10], [12, .01, 0, .12], [18, .05, .06, 0], [19, .03, .02, 0], [20, .01, .10, 0], [21, .02, .03, 0], [23, .05, .02, .05], [25, 0, 0, .03], [28, 0, 0, .03], [31, 0, 0, .05]]) { const S = ZONES[z].share; for (let i = S.length; i < 21; i++) S[i] = 0; for (let i = 0; i < 18; i++) S[i] = S[i] || 0; S[18] = a; S[19] = b; S[20] = c; }
// green or brown: how much each of these turns the plants of a spot brown. Dry land: drought = far from water and hollows, sun = slopes facing the sun, crest = thin soil, inland = far from
// the bay's fog, spots = patches that follow nothing. Marsh: back = far from the channels, where last year's stems stand uncombed by the tide, salt = beside dry land and salt pans, pond = beside standing water. grass: grasses and herbs turn this much of what shrubs and reeds do
export const DRY = { base: -.14, drought: .44, sun: .30, crest: .24, inland: .14, spots: .46, marsh: -.06, back: .40, salt: .42, pond: .30, most: .9, grass: .55 };
// winter pools of the vernal pool fields: how big across in meters, how much of the ground they take (higher = less), and the rings they dry in, from the rim inward:
// each flower's ring as [starts, best from, best to, ends] in depth (0 rim, 1 bottom), then how thin plants stand on the last wet mud
export const POOL = { size: 44, less: .16, ring: { 1: [.02, .10, .30, .48], 3: [.18, .32, .52, .72], 5: [.42, .6, .95, 1.2] }, floor: .35, dark: .55 };
// marshes grow in big solid stands, not in small tufts: how many times wider their stands are than on dry land, how deep the gaps between plants, and the
// ponds far from the channels: how big across in meters, how much of the marsh they take (higher = less)
// pull: how far shapes are stretched along slow bends, in meters; group: how strongly ponds keep to some parts of a marsh; even: how evenly the rest is covered
export const MARSH = { stands: 3.2, sort: 1.3, thin: .80, thick: 1.15, pond: 120, less: { 13: .74, 18: .86, 19: .98 }, pull: 60, group: .9, even: .30,
  // round stands of tule and bulrush out on the plain of a brackish marsh, each spread from one plant: grid in meters, smallest and biggest half width, share of the grid with a stand (they gather in some parts of a marsh and leave others out), how ragged their edges are, green = how much less brown they are
  // plain: how much browner the low plants of a brackish plain are than DRY makes them
  // belt: how wide the reeds along the smallest and the biggest channel are, against the full belt
  round: { grid: 40, r: [4, 40], share: .16, rough: .16, pull: 8, green: .75 }, belt: [.34, 1.15], plain: .30 };
// bare salt crust in alkali meadows and salt pans: size in meters, how much of the ground it takes (higher = less), its color; gravel lying open on thin rocky ground
// bare mudflats at low tide. flat: the damp, smooth mud, belt: the darker, wrinkled mud along the marsh and beside channels, film: a skin of water, which takes the color of the sky (share: how much of the flat it covers)
// wide: narrowest and widest belt in meters, runnel: how wide its small runnels are and how deep they look, bands: width in meters of the wetter and drier strips that follow the water's edge, vary: how much lighter and darker they get
export const MUD = { flat: [77, 74, 71], belt: [60, 58, 55], film: [86, 91, 95], share: .20, wide: [16, 95], channel: [3, 20], runnel: [6.5, .5], bands: [62, 23, 9], vary: .22, soaked: .22,
  // what the streams left behind (mudhist.py works out where they ran): silt: pale fresh sediment of younger beds, bars and sheets, fill: dark fine mud in abandoned beds, hollows and gullies, rust: browner, drier mud, thickest at rust[0..3] meters from the marsh, sand: the streaky strip below a beach
  silt: [120, 115, 107], fill: [44, 44, 46], brown: [88, 73, 60], rust: [15, 60, 170, 420], sand: [126, 119, 108], strength: [.80, .8, .42],
  // green: plants take hold where the mud lies still, along the edge to the next ecosystem: narrowest and widest strip in meters, how ragged, how sheltered from open water (meters), how far out single round stands reach (times the strip), share of those
  green: { wide: [6, 58], ragged: 15, shelter: [25, 120], out: 2.4, stands: .30 } };
export const SALT = { size: 85, less: .20, group: .75, few: .22, color: [160, 153, 142], damp: [112, 104, 94], pan: .75 };
export const GRAVEL = { size: 110, less: .02, group: .7, few: .20, most: 215 };
// a few ecosystems elsewhere in the Bay Area, grown like their nearest relative until each has rules of its own
export const ALIAS = { 26: 12, 29: 8, 30: 16 };
// what each plant patch above likes: damp hollows, sun-facing slopes, thin crest soil, tree shade (minus = shuns it)
export const LIKES = [[-.5, .5, .9, -.6], [-.4, .1, 0, -1], [.5, -1.1, -.1, -.2], [2.3, -.3, -.8, 0], [2.5, 0, -.8, -.4], [1.6, -.3, -1, .2], [.3, .1, -.2, -.3], [.15, -1.0, -.1, .5], [-1.1, 1.4, 1, -1], [1.1, -1.7, -.2, 1.2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [.1, -.4, -.3, 3.2], [-.7, .9, .7, -.6], [-.2, -.6, .5, 0], [.8, 0, -.5, -.5], [1.2, -.8, -.5, .5], [2.4, 0, -.8, -.3], [2.6, .1, -.6, -.9], [.1, -1.4, 0, .9]];
// a trace of these turns up in any dry region where the spot suits it: a seep, a shady bank, a stony crest, under a lone oak
export const GUEST = [.02, 0, .01, .005, .009, .02, .02, .006, .012, .005, 0, 0, 0, .012, 0, 0, 0, .002, .005, .002, .003];
// plant patches by distance from water: [first, thickest from, thickest to, last, how strongly]; scar = how much each patch takes to old channels and cut-off loops
export const NEAR = { patch: { 0: [-1, 0, .8, 1.5, -2.6], 1: [-1, 0, .7, 1.5, -2.2], 3: [-1, 0, .2, .5, 3], 4: [-1, 0, .35, .8, 2.2], 5: [.3, .6, 1.4, 2.2, 3.2], 6: [.6, 1, 2, 2.8, .8], 7: [.8, 1.3, 2, 2.8, 1.2], 8: [-1, 0, 1.2, 2.2, -3], 9: [0, .15, .6, 1, 1.4], 13: [.1, .3, .9, 1.2, 1.6], 17: [.05, .15, .7, 1, 3], 18: [-1, 0, .4, .9, 2.4], 19: [-1, 0, .3, .7, 1.4] }, scar: [-2, -2, -1, 2.6, 3.2, 1.6, 0, -.5, -3, 0, -1, 1.6, 2.6, 0, -3, -3, -1, .6, 2.9, 2.4, -.6] };
// orange on sunny thin soil, yellow and white in the damp lows, blue between, pink in damp lows
export const FLIKE = [[-.35, .3, .2], [.35, 0, -.1], [0, .1, .05], [.25, -.1, -.1], [.35, -.1, -.2], [.2, 0, 0]];
// the usual dampness, heat and thinness of each region, so only spots that differ from it change
export const USUAL = { 0: [0, 0, 0], 1: [.09, 0, -.04], 3: [.55, 0, -.2], 4: [.22, 0, -.03], 6: [.04, 0, -.02], 7: [-.05, .4, 0], 8: [.05, -.04, 0], 9: [.13, -.45, .04], 10: [.07, .08, -.04], 11: [-.31, 0, .36], 12: [.14, -.33, .03], 21: [.1, .02, -.06], 22: [.06, -.05, -.02], 23: [.5, 0, -.15], 25: [0, -.11, .09], 27: [-.09, .12, .18], 28: [-.1, .27, .13], 31: [.07, -.27, .1], 32: [.08, 0, -.05] };
// loose and standing rock on the bare ground
export const STONES = [
  { id: 'stone', kind: 'stone', small: 1, dia: [.10, .62], h: [.42, .72], a: [0, 0, 0], b: [0, 0, 0] },
  { id: 'boulder', kind: 'stone', dia: [.7, 3.2], h: [.42, .8], a: [0, 0, 0], b: [0, 0, 0] },
  { id: 'ledge', kind: 'stone', big: 1, dia: [3.4, 9.5], h: [.2, .4], a: [0, 0, 0], b: [0, 0, 0] },
];
