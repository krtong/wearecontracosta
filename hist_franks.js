// Franks Tract, annual snapshots between the 1916 and 1953 USGS sheets.
// State Parks and USACE date the temporary flood to 1936 (repaired by October).
// The 2017 engineering assessment gives 1937 instead. The 1937 orthophotos
// show cultivated fields. The February 1938 False River breach was permanent.
// https://www.parks.ca.gov/?page_id=490
// https://www.spk.usace.army.mil/Portals/12/documents/civil_works/Delta/DeltaStudy/Delta%20Study%20Draft%20Integrated%20FSEIS.pdf#page=188
// https://nrm.dfg.ca.gov/FileHandler.ashx?DocumentID=155004#page=10
export const tractYears = [
  { y: 1936, label: 'Franks Tract floods' },
  { y: 1937, label: 'Franks Tract after levee repairs, reconstructed' },
  { y: 1938, label: 'False River levee fails permanently' }
];

export function franksStage(y) {
  if (y >= 1953) return null; // the next sheet maps the flooded basin
  const year = Math.round(y); // match the year printed on the dial
  if (year === 1936) return 'temporary';
  if (year === 1937) return 'fields';
  return year >= 1938 ? 'permanent' : null;
}

// Coordinates on a 5 m grid, UTM 10N (619400 E, 4214000 N) at top left.
// Follow the printed sheet at the banks. Inside, trace CDFW's Sacramento
// Delta 1937 mosaic and the overlapping 21 Oct 1937 ABD frames 34-10/11/12.
// https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/Sacramento_Delta_1937/ImageServer
// The diagonal cross levee separates Little Franks Tract in the west.
const levee = new Path2D(`
 M73 430 L142 393 Q174 390 193 395 Q200 401 207 410
 C229 413 251 410 271 414 Q307 418 300 387
 C297 368 262 365 255 329 Q255 310 265 292
 C269 263 289 222 307 195 Q319 180 318 155
 Q322 127 335 135 C352 142 353 159 387 171
 Q418 181 417 201 Q419 218 443 234 Q463 244 473 227
 C480 206 458 200 492 189 Q520 177 542 163
 Q589 142 627 130 L674 116 Q702 112 721 85
 Q746 53 761 64 Q779 83 805 79 Q830 85 849 80
 Q866 76 877 88 Q896 103 918 111 Q933 115 934 137
 C940 175 957 189 953 256 Q953 300 944 345
 C938 379 931 421 923 463 Q915 491 922 540
 C926 580 933 592 931 621 Q934 641 948 670
 Q965 711 994 741 Q993 747 973 743 Q947 740 923 750
 L867 773 Q844 784 838 813 Q832 834 806 844
 Q777 853 759 849 Q737 847 722 869 Q711 883 684 891
 Q655 901 667 949 Q675 976 649 981 Q615 1001 581 1004
 C544 966 526 883 480 812 Q458 778 447 777
 Q410 766 387 743 Q365 734 348 711 Q340 700 320 694
 Q307 684 304 662 Q296 620 281 605 Q272 588 252 598
 Q218 626 222 595 C227 547 194 506 145 525 Q109 540 109 509
 Q109 490 91 465 Q90 441 73 430 Z
`);
// The 1916 sheet and the earlier channel mask disagree at the northern
// levee. Trace the river too, so a breach always opens into navigable water.
// The small islet at the bend and the western cross-levee stay on the sheet.
const falseRiver = new Path2D(`
 M456 149 C485 127 538 130 591 107 Q620 104 655 85
 L701 45 Q717 16 741 16 Q832 15 947 39 Q963 45 985 21
 L995 31 Q970 88 966 150 L957 126 Q944 102 913 88
 L878 62 Q870 56 856 60 L835 64 797 60
 Q782 64 769 50 Q757 30 742 44 Q719 61 709 81
 Q696 100 675 103 Q646 107 616 119 L550 141
 Q525 148 502 165 Q495 172 476 177 Q465 178 464 195
 Q467 234 443 223 Q423 215 423 187 Q420 168 403 162
 L389 154 399 148 Q431 168 456 149Z
 M442 183 C431 188 439 210 447 210 Q451 210 454 201 L462 180 Q464 173 442 183Z
`);
// The February 1938 breach is reported along False River. Positions and
// scour shapes in these annual snapshots are approximate.
const gaps = {
  temporary: new Path2D(`M742 34 Q752 43 746 54 L742 61 746 65
    Q750 70 744 79 L773 81 Q760 70 764 64 L762 55 Q758 46 765 29Z`),
  permanent: new Path2D(`M562 112 Q576 121 572 132 L573 138
    Q578 144 565 156 L609 150 Q589 139 591 133 L589 128 Q586 118 598 105Z`)
};
// Agricultural blocks and cuts traced in the October frames. Closed polygons
// represent visible changes in cultivation, not surveyed ownership boundaries.
// Omit the straight mosaic seams at rows 302, 470, and 880 and column 350.
const plots = [
  ['#b7af6a52', 'M339 137 L361 291 535 305 550 161 461 202 419 184Z'],
  ['#c78c472e', 'M550 161 L535 305 648 314 672 115Z'],
  ['#99985d55', 'M361 291 L535 305 522 415 359 406Z'],
  ['#c6955849', 'M409 409 L522 415 509 498 405 492Z'],
  ['#ada76250', 'M535 305 L648 314 626 513 509 498Z'],
  ['#cf97412e', 'M354 492 L545 505 532 561 502 618 325 572Z'],
  ['#a4a46b58', 'M325 572 L502 618 428 754 343 708 375 635 312 606Z'],
  ['#b8a16254', 'M502 618 L532 561 615 640 483 788 428 754Z'],
  ['#ac995839', 'M495 779 L623 906 570 968 474 800Z'],
  ['#a0a77038', 'M552 715 L640 622 667 671 715 691 588 749Z'],
  ['#c99c5536', 'M628 791 L776 710 816 744 672 830Z'],
  ['#a8a9654a', 'M674 829 L844 757 839 798 704 862Z'],
  ['#b6ae7154', 'M815 299 L917 293 908 383 835 385 806 375Z'],
  ['#9589566b', 'M844 696 L912 716 914 751 842 736Z']
].map(([color, path]) => [color, new Path2D(path)]);

const cuts = new Path2D(`
 M339 138 L361 291 535 305 649 314
 M550 161 L535 305 522 415 509 498
 M594 144 L578 309 M615 135 L599 310 M622 312 L598 508
 M361 291 L354 490 M402 295 L397 408 M359 406 L522 415 M409 409 L405 492
 M354 492 L325 572 312 606 M401 495 L375 635 M464 500 L388 688 M545 505 L532 561 502 618 428 754
 M325 572 L502 618 576 685 M532 561 L615 640 M569 596 L475 733
 M312 606 L375 635 343 708 M347 661 L436 711 416 748
 M402 693 L382 729 M455 704 L536 731
 M494 779 L623 906 M552 715 L716 871 M519 804 L565 766 651 845
 M588 749 L715 691 M627 791 L776 710 M650 841 L844 757
 M704 862 L839 798 M612 661 L747 844 M697 699 L809 826
 M835 385 L806 375 815 299 917 293 908 383Z
 M870 296 L865 383 M878 215 L948 214 M917 293 L927 293 930 219
 M914 751 L912 716 844 696 842 736Z
`);

// Lighter traces east of the central drain and across the southern fields.
// The photographs show breaks in these lines. Leave the gaps open.
const faintCuts = new Path2D(`
 M679 161 L715 162 M677 179 Q696 175 707 161 M782 139 L835 143 844 130
 M852 137 L932 141 M813 299 L790 300 775 355 M806 375 L774 361
 M889 212 L891 290 M815 314 L884 311 M812 329 L850 326
 M819 342 L866 339 M832 356 L864 358 M877 294 L873 319
 M654 385 L716 403 M766 420 L826 443 850 443 M754 447 L869 484
 M668 429 L693 433 765 455 M777 460 L869 492 882 384
 M719 362 L705 397 M822 413 L803 466 M670 499 L733 515
 M794 620 L850 641 835 694 763 671 766 647
 M846 691 L920 714 M842 736 L854 763 M866 705 L860 741
 M537 560 L556 510 M506 557 L527 516 M415 588 L454 497
 M525 666 L572 703 M477 657 L554 701 M415 720 L484 753
 M558 715 L592 681 629 721 M498 781 L480 795 M593 756 L531 814
 M605 769 L543 828 M597 804 L637 845 668 827
 M623 906 L648 879 M554 883 L590 938 601 927
 M585 984 L637 973 653 968 M537 881 L568 941 555 951
`);
// Pale, irregular fans visible below the pooled water in the northeast.
// Keep the fine bank lines broken rather than interpreting them as ditches.
const banks = new Path2D(`
 M782 143 Q815 162 827 205 L845 182 853 177 M756 166
 C779 209 774 237 748 275 Q731 301 731 341
 M721 173 Q713 190 718 211 Q724 235 703 276 L697 290
 M772 195 Q805 235 779 294 L758 344
 M848 148 Q849 173 834 181 M892 215 Q884 237 901 265 L904 281
 M741 185 Q751 211 735 232 T717 273
 M861 599 Q865 633 883 658 L895 665 915 690
 M481 489 Q475 473 463 488 M450 499 Q442 521 474 535 Q501 543 506 503
`);

// How Slough remains in the period sheet. Follow its bends to the pumping
// works, and connect the southwestern farm track to the existing road.
const drains = new Path2D(`
 M674 125 L650 334 629 517 Q631 545 639 551 Q656 564 647 583 L643 615
 Q668 632 670 650 Q671 668 695 658 Q717 649 717 663
 C721 696 716 725 744 711 Q762 699 777 708 Q784 712 802 717
 C828 723 808 757 832 750 Q844 747 840 766 Q835 782 857 778
 M651 331 L835 382 M336 487 L580 503 629 514 M638 618 L482 792
`);

// Dark crescent below the north bank appears in both the mosaic and
// ABD 34-10. Its wet margin is interpreted, not a measured water level.
const northPool = new Path2D(`
 M882 112 L879 108 877 109 876 106 870 102 836 92 823 91 816 89
 Q781 87 767 94 L754 101 741 113 739 117 728 125 732 125 735 132
 L732 138 735 142 737 142 736 139 738 138 739 140 744 143 741 148
 L750 146 752 148 754 146 751 143 753 128 759 128 763 130 762 125
 L759 125 759 119 762 121 763 123 772 123 772 126 777 130 777 134
 L779 134 781 126 779 122 774 120 770 121 766 119 767 116 765 115
 L768 110 Q787 104 810 94 L834 97 846 103 854 102 869 107 878 112Z
 M565 341 L569 350 581 346 579 342 574 345 571 342Z
 M572 363 L575 367 584 368 586 366 582 366 580 363 576 365Z
 M564 354 L572 356 570 352Z M580 332 L584 336 586 335 585 330Z
`);
const wetTraces = new Path2D(`
 M680 181 Q701 166 712 166 L728 156 735 139 M741 145 Q745 172 738 186 L741 207
 M759 127 L761 158 773 172 M779 132 L798 144 805 150 813 146 825 156
 M535 392 Q552 387 559 382 T566 372 Q560 367 570 356 L576 348
 M558 394 Q569 385 575 377 L580 376 M586 334 Q594 344 582 353
 M643 553 Q660 554 666 543 T685 535 Q690 526 702 527
`);

// Conventional marsh ticks, restricted to the irregular wet pockets.
const sedges = new Path2D(`
 M700 182 h13 m-8 0 l-2 -4 m5 4 l1 -5 M714 175 h9 M728 188 h13 m-7 0 v-5
 M752 178 h11 m-7 0 l-2 -4 m6 4 l1 -6 M775 152 h13 M785 162 h9 m-5 0 v-4
 M796 152 h8 M733 198 h7 M579 338 h11 m-6 0 v-5 M566 349 h11 M578 359 h14
 M551 367 h12 m-7 0 l-2 -5 m6 5 v-4 M566 378 h10 M547 388 h13
 M536 383 h10 M550 394 h7 M669 541 h11 m-5 0 v-4 M683 532 h8
`);
const crossLevee = new Path2D('M73 430 L142 393');
function line(ctx, path, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(path);
}
const clearType = new Path2D();
clearType.rect(0, 0, 1040, 1040);
for (const [x,y] of [[395,416],[470,415],[547,414],[624,413],[702,411],[780,410],
                     [440,601],[516,600],[594,599],[672,598],[748,597]]) {
  clearType.moveTo(x+14,y);
  clearType.ellipse(x, y, 14, 15, 0, 0, 2*Math.PI);
  clearType.closePath();
}
clearType.rect(737, 783, 113, 16);

function fields(ctx) {
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [color, path] of plots) {
    ctx.fillStyle = color;
    ctx.fill(path);
  }
  // The sheet leaves space around individual letters. Knock fine
  // boundaries out under the type instead of moving the mapped cuts.
  ctx.save();
  ctx.clip(clearType, 'evenodd');
  line(ctx, cuts, '#88603990', 1.35);
  line(ctx, banks, '#ad713685', 1.4);
  ctx.setLineDash([5, 2.5]);
  line(ctx, faintCuts, '#794b31a0', 1.1);
  ctx.restore();
  line(ctx, drains, '#526e75', 2.5);
  line(ctx, drains, '#a9ccca', 1.2);
  ctx.fillStyle = '#96bec2';
  ctx.fill(northPool);
  line(ctx, northPool, '#537780', 1.6);
  line(ctx, wetTraces, '#507582', 1.7);
  line(ctx, sedges, '#597982', 1.3);
  line(ctx, levee, '#965635', 3.5);
}

// Draw only the tiles that intersect the tract, at the current tile scale.
// Red holds the water fraction, green selects the sheet's two title lines,
// alpha controls which pixels to replace. Black restores the printed banks
// where the pre-reclamation water mask would cut through the levee.
const water = [75, 111, 94, 128]; // History open water, including its shader code
let ctx;
export function intersectsFranks({ e0, n0, S }) {
  return e0 <= 35500 && e0 + S >= 30600 && n0 <= -12350 && n0 + S >= -17500;
}

export function paintFranks(stage, frame, sheet, out) {
  if (!intersectsFranks(frame)) return;
  const { e0, n0, k } = frame;
  if (!ctx) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }
  const dry = stage === 'fields';
  ctx.clearRect(0, 0, 256, 256);
  ctx.save();
  ctx.setTransform(5*k, 0, 0, 5*k, (30400-e0)*k, (-17500-n0)*k);
  ctx.lineJoin = 'round';
  line(ctx, levee, '#000', 17);
  ctx.fillStyle = dry ? '#000' : '#f00';
  ctx.fill(levee);
  ctx.fillStyle = '#f00';
  ctx.fill(falseRiver, 'evenodd');
  if (!dry) {
    ctx.fill(gaps[stage]);
    ctx.fillStyle = '#ff0';
    ctx.fillRect(380, 397, 252, 36);
    ctx.fillRect(687, 397, 108, 36);
    ctx.fillRect(425, 583, 189, 32);
    ctx.fillRect(658, 583, 110, 32);
  }
  const mask = ctx.getImageData(0, 0, 256, 256).data;
  ctx.save();
  ctx.resetTransform();
  ctx.clearRect(0, 0, 256, 256);
  ctx.restore();
  if (dry) {
    ctx.save();
    ctx.clip(levee);
    fields(ctx);
    ctx.restore();
  }
  line(ctx, crossLevee, '#945332', 6);
  line(ctx, crossLevee, '#efd4a6', 3);
  const ink = ctx.getImageData(0, 0, 256, 256).data;
  ctx.restore();

  for (let r = 0; r < 256; ++r) {
    // The sheet runs north to south and the output texture south to north.
    let q = (255-r)*1024;
    for (let p = r*1024, end = p+1024; p < end; p+=4, q+=4) {
      const coverage = mask[p+3]/255;
      if (!coverage) continue;
      const wet = mask[p]/255;
      // Preserve original ink where it is already darker than the new marks.
      const color = ink[p+3]/255 * Math.min(1, Math.max(0, (sheet[p+1]-85)/115));
      const type = mask[p+1]/255 * Math.max(0, (185-sheet[p])/210);
      for (let c = 0; c < 4; ++c) {
        const land = c === 3 ? 255 : sheet[p+c] + color*(ink[p+c]-sheet[p+c]);
        const lake = c === 3 ? water[c] : water[c]*(1-type);
        const value = land + wet*(lake-land);
        out[q+c] = Math.round(out[q+c] + coverage*(value-out[q+c]));
      }
    }
  }
}
