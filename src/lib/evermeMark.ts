// An open-horizon symbol for new installations, drawn on the same canvas as the admin logo.
export const EVERME_MARK = [
  {
    start: [324, 540],
    curves: [
      [278, 307, 469, 145, 669, 160],
      [791, 170, 907, 257, 947, 361],
      [800, 250, 553, 283, 494, 526],
      [431, 553, 361, 567, 324, 540],
    ],
  },
  {
    start: [232, 637],
    curves: [
      [429, 740, 626, 355, 956, 464],
      [1003, 476, 1047, 498, 1066, 521],
      [899, 457, 713, 768, 451, 722],
      [348, 704, 274, 682, 232, 637],
    ],
  },
  {
    start: [406, 765],
    curves: [
      [642, 829, 848, 603, 1001, 575],
      [968, 837, 652, 966, 406, 765],
    ],
  },
  {
    start: [671, 382],
    curves: [
      [803, 334, 798, 483, 672, 490],
      [599, 490, 596, 402, 671, 382],
    ],
  },
] as const;

export const EVERME_MARK_PATHS = EVERME_MARK.map(({ start, curves }) =>
  ['M ' + start.join(' '), ...curves.map((edge) => 'C ' + edge.join(' ')), 'Z'].join(' '),
);
