import type { DemoCatalogId } from './demo-assets';
export interface AssetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface DemoPlacement {
  source: AssetRect;
  target: AssetRect;
}
/** Display-only calibration of immutable photos in the canonical canvas. Shoulder and body bands share an exact edge. */
export const DEMO_LAYOUT: Record<DemoCatalogId, { crop: AssetRect; patches: DemoPlacement[] }> = {
  'top-ivory': {
    crop: {
      x: 194,
      y: 411,
      width: 637,
      height: 671,
    },
    patches: [
      {
        source: {
          x: 194,
          y: 411,
          width: 637,
          height: 150,
        },
        target: {
          x: 256,
          y: 350,
          width: 512,
          height: 45,
        },
      },
      {
        source: {
          x: 194,
          y: 561,
          width: 637,
          height: 521,
        },
        target: {
          x: 256,
          y: 395,
          width: 512,
          height: 420,
        },
      },
    ],
  },
  'top-black': {
    crop: {
      x: 134,
      y: 392,
      width: 749,
      height: 741,
    },
    patches: [
      {
        source: {
          x: 134,
          y: 392,
          width: 749,
          height: 150,
        },
        target: {
          x: 242,
          y: 350,
          width: 540,
          height: 45,
        },
      },
      {
        source: {
          x: 134,
          y: 542,
          width: 749,
          height: 591,
        },
        target: {
          x: 242,
          y: 395,
          width: 540,
          height: 435,
        },
      },
    ],
  },
  'top-sage': {
    crop: {
      x: 124,
      y: 337,
      width: 777,
      height: 813,
    },
    patches: [
      {
        source: {
          x: 124,
          y: 337,
          width: 777,
          height: 150,
        },
        target: {
          x: 273,
          y: 345,
          width: 486,
          height: 45,
        },
      },
      {
        source: {
          x: 124,
          y: 487,
          width: 777,
          height: 663,
        },
        target: {
          x: 273,
          y: 390,
          width: 486,
          height: 460,
        },
      },
    ],
  },
  'top-blue': {
    crop: {
      x: 169,
      y: 364,
      width: 687,
      height: 764,
    },
    patches: [
      {
        source: {
          x: 169,
          y: 364,
          width: 687,
          height: 150,
        },
        target: {
          x: 275,
          y: 345,
          width: 480,
          height: 45,
        },
      },
      {
        source: {
          x: 169,
          y: 514,
          width: 687,
          height: 614,
        },
        target: {
          x: 275,
          y: 390,
          width: 480,
          height: 472,
        },
      },
    ],
  },
  'top-stone': {
    crop: {
      x: 166,
      y: 357,
      width: 688,
      height: 731,
    },
    patches: [
      {
        source: {
          x: 166,
          y: 357,
          width: 688,
          height: 150,
        },
        target: {
          x: 270,
          y: 337,
          width: 490,
          height: 45,
        },
      },
      {
        source: {
          x: 166,
          y: 507,
          width: 688,
          height: 581,
        },
        target: {
          x: 270,
          y: 382,
          width: 490,
          height: 475,
        },
      },
    ],
  },
  'bottom-charcoal': {
    crop: {
      x: 320,
      y: 579,
      width: 393,
      height: 884,
    },
    patches: [
      {
        source: {
          x: 320,
          y: 579,
          width: 393,
          height: 884,
        },
        target: {
          x: 333,
          y: 763,
          width: 368,
          height: 638,
        },
      },
    ],
  },
  'bottom-sand': {
    crop: {
      x: 331,
      y: 607,
      width: 366,
      height: 803,
    },
    patches: [
      {
        source: {
          x: 331,
          y: 607,
          width: 366,
          height: 803,
        },
        target: {
          x: 337,
          y: 763,
          width: 360,
          height: 638,
        },
      },
    ],
  },
  'bottom-denim': {
    crop: {
      x: 352,
      y: 579,
      width: 326,
      height: 869,
    },
    patches: [
      {
        source: {
          x: 352,
          y: 579,
          width: 326,
          height: 869,
        },
        target: {
          x: 357,
          y: 763,
          width: 320,
          height: 638,
        },
      },
    ],
  },
  'bottom-olive': {
    crop: {
      x: 328,
      y: 532,
      width: 369,
      height: 887,
    },
    patches: [
      {
        source: {
          x: 328,
          y: 532,
          width: 369,
          height: 887,
        },
        target: {
          x: 342,
          y: 763,
          width: 350,
          height: 638,
        },
      },
    ],
  },
  'bottom-shorts': {
    crop: {
      x: 270,
      y: 734,
      width: 486,
      height: 582,
    },
    patches: [
      {
        source: {
          x: 270,
          y: 734,
          width: 486,
          height: 582,
        },
        target: {
          x: 357,
          y: 763,
          width: 318,
          height: 307,
        },
      },
    ],
  },
  'glasses-dark': {
    crop: {
      x: 373,
      y: 217,
      width: 278,
      height: 90,
    },
    patches: [
      {
        source: {
          x: 373,
          y: 217,
          width: 278,
          height: 90,
        },
        target: {
          x: 443,
          y: 207,
          width: 143,
          height: 46,
        },
      },
    ],
  },
  'glasses-round': {
    crop: {
      x: 368,
      y: 187,
      width: 288,
      height: 93,
    },
    patches: [
      {
        source: {
          x: 368,
          y: 187,
          width: 288,
          height: 93,
        },
        target: {
          x: 443,
          y: 201,
          width: 143,
          height: 46,
        },
      },
    ],
  },
  'shoes-court': {
    crop: {
      x: 251,
      y: 1223,
      width: 520,
      height: 233,
    },
    patches: [
      {
        source: {
          x: 251,
          y: 1223,
          width: 214,
          height: 233,
        },
        target: {
          x: 374,
          y: 1360,
          width: 118,
          height: 108,
        },
      },
      {
        source: {
          x: 560,
          y: 1223,
          width: 211,
          height: 233,
        },
        target: {
          x: 559,
          y: 1360,
          width: 118,
          height: 108,
        },
      },
    ],
  },
  'shoes-loafer': {
    crop: {
      x: 193,
      y: 1200,
      width: 640,
      height: 256,
    },
    patches: [
      {
        source: {
          x: 193,
          y: 1200,
          width: 268,
          height: 256,
        },
        target: {
          x: 374,
          y: 1363,
          width: 118,
          height: 105,
        },
      },
      {
        source: {
          x: 568,
          y: 1200,
          width: 265,
          height: 256,
        },
        target: {
          x: 559,
          y: 1363,
          width: 118,
          height: 105,
        },
      },
    ],
  },
  'shoes-boots': {
    crop: {
      x: 263,
      y: 1180,
      width: 499,
      height: 262,
    },
    patches: [
      {
        source: {
          x: 263,
          y: 1180,
          width: 216,
          height: 262,
        },
        target: {
          x: 374,
          y: 1311,
          width: 118,
          height: 157,
        },
      },
      {
        source: {
          x: 542,
          y: 1180,
          width: 220,
          height: 262,
        },
        target: {
          x: 559,
          y: 1311,
          width: 118,
          height: 157,
        },
      },
    ],
  },
  'top-white': {
    crop: { x: 314, y: 312, width: 396, height: 445 },
    patches: [
      {
        source: { x: 314, y: 312, width: 396, height: 445 },
        target: { x: 314, y: 312, width: 396, height: 445 },
      },
    ],
  },
  'bottom-black-jeans': {
    crop: { x: 355, y: 679, width: 305, height: 675 },
    patches: [
      {
        source: { x: 355, y: 679, width: 305, height: 675 },
        target: { x: 355, y: 679, width: 305, height: 675 },
      },
    ],
  },
  'shoes-cream-runner': {
    crop: { x: 341, y: 1274, width: 342, height: 148 },
    patches: [
      {
        source: { x: 341, y: 1274, width: 342, height: 148 },
        target: { x: 341, y: 1274, width: 342, height: 148 },
      },
    ],
  },
};
