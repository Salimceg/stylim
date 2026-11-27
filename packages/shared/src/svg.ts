import type { OutfitSelection, WardrobeItem } from './models';
import { getLayers } from './outfits';

const FRAME = 'xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536"';
const svg = (body: string, viewBox = '0 0 1024 1536') =>
  `<svg ${FRAME.replace('viewBox="0 0 1024 1536"', `viewBox="${viewBox}"`)}>${body}</svg>`;
const inner = (value: string) => value.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] ?? character,
  );
const safeColor = (value: string | undefined, fallback: string) =>
  value && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(value) ? value : fallback;
const colorMap: Record<string, string> = {
  white: '#eeeae0',
  black: '#252a27',
  cream: '#e1dccb',
  beige: '#c5b8a1',
  navy: '#303d50',
  gray: '#a5a59d',
  grey: '#a5a59d',
  olive: '#7b8064',
  brown: '#674a3c',
  blue: '#718c9d',
  burgundy: '#70423e',
  sage: '#9ba88b',
  terracotta: '#b16e53',
};
const color = (item: WardrobeItem) => {
  const value = item.colors[0]?.toLowerCase();
  return safeColor(value ? (colorMap[value] ?? value) : undefined, '#aaa995');
};

/** The one stable body for this demo. Every prepared garment shares this coordinate space. */
export function baseAvatarSvg(): string {
  return svg(`<defs>
    <linearGradient id="av-skin" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#b98266"/><stop offset=".36" stop-color="#d7a184"/><stop offset=".7" stop-color="#e5b398"/><stop offset="1" stop-color="#c58d70"/></linearGradient>
    <linearGradient id="av-leg" x1="0" y1="0" x2="1" y2=".2"><stop stop-color="#c48e72"/><stop offset=".55" stop-color="#e0ad90"/><stop offset="1" stop-color="#b17c62"/></linearGradient>
    <linearGradient id="av-hair" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#514032"/><stop offset=".45" stop-color="#352d26"/><stop offset="1" stop-color="#241f1c"/></linearGradient>
    <linearGradient id="av-under" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#b3aaa0"/><stop offset=".5" stop-color="#ccc3b8"/><stop offset="1" stop-color="#aaa095"/></linearGradient>
  </defs>
  <ellipse cx="512" cy="1452" rx="167" ry="18" fill="#3b3e32" opacity=".09"/>
  <path d="M427 740 Q410 850 427 988 L438 1131 424 1359 Q402 1384 401 1415 Q434 1436 480 1418 L491 1380 500 1100 512 879 533 1100 537 1376 552 1418 Q600 1435 631 1410 L599 1356 590 1119 606 985 Q617 850 597 740Z" fill="url(#av-leg)"/>
  <path d="M447 833 Q450 965 467 1015 M563 830 Q572 965 555 1016 M447 1140 Q459 1245 447 1331 M579 1140 Q567 1251 580 1332" fill="none" stroke="#9d6853" stroke-width="4" opacity=".2"/>
  <path d="M421 401 Q385 398 365 443 L336 651 306 868 Q287 897 294 926 L310 949 Q320 955 325 938 L323 908 333 933 Q343 940 347 924 L351 881 391 708 426 556Z" fill="url(#av-skin)"/>
  <path d="M603 401 Q639 398 659 443 L688 651 718 868 Q737 897 730 926 L714 949 Q704 955 699 938 L701 908 691 933 Q681 940 677 924 L673 881 633 708 598 556Z" fill="url(#av-skin)"/>
  <path d="M337 867 326 899 M313 906 315 936 M687 867 698 899 M711 906 709 936" stroke="#9c6955" stroke-width="2.3" fill="none" opacity=".55"/>
  <path d="M471 299 469 378 Q449 394 414 405 L432 551 422 754 Q466 794 512 788 Q558 793 602 754 L592 551 610 405 Q575 394 555 378 L551 299Z" fill="url(#av-skin)"/>
  <path d="M477 318 Q516 351 548 317 L550 346 Q517 368 472 340Z" fill="#a66c55" opacity=".36"/>
  <path d="M464 384 491 403 M560 384 533 403" stroke="#aa745e" stroke-width="3" fill="none" opacity=".5"/>
  <path d="M420 423 464 400 Q513 448 560 400 L604 423 591 556 603 777 Q513 798 421 777 L433 556Z" fill="url(#av-under)"/>
  <path d="M443 427 Q511 466 580 427 M439 770 Q511 783 585 770" fill="none" stroke="#eee8df" stroke-width="3" opacity=".5"/>
  <path d="M422 766 Q510 789 602 766 L608 827 547 871 512 826 477 871 416 827Z" fill="#b6aca0"/>
  <ellipse cx="442" cy="253" rx="15" ry="27" fill="#c48d70"/><ellipse cx="582" cy="253" rx="15" ry="27" fill="#c48d70"/>
  <path d="M443 201 Q439 157 476 146 Q526 125 566 166 Q589 191 581 249 L570 292 Q546 327 513 337 Q477 329 454 294 L442 250Z" fill="url(#av-skin)"/>
  <path d="M448 231 Q445 211 454 186 Q503 196 555 171 Q573 182 578 223 L586 239 Q607 174 566 143 Q525 110 478 130 Q425 137 430 203 L438 238Z" fill="url(#av-hair)"/>
  <path d="M445 180 Q480 143 547 151 M443 192 Q485 151 558 160 M459 150 Q501 131 542 144" stroke="#806853" stroke-width="3" fill="none" opacity=".4"/>
  <path d="M459 233 Q477 224 493 232 M530 232 Q548 225 565 233" fill="none" stroke="#574034" stroke-width="5" stroke-linecap="round"/>
  <path d="M460 246 Q477 235 492 247 Q477 253 460 246 M531 247 Q548 235 563 246 Q548 253 531 247" fill="#f3e9dc"/>
  <ellipse cx="478" cy="245" rx="5" ry="5.7" fill="#473f35"/><ellipse cx="548" cy="245" rx="5" ry="5.7" fill="#473f35"/>
  <circle cx="479" cy="243" r="1.4" fill="#fff"/><circle cx="549" cy="243" r="1.4" fill="#fff"/>
  <path d="M513 246 506 271 Q512 278 523 271" stroke="#ad775f" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M494 294 Q511 284 530 294 Q513 310 494 294Z" fill="#ac7062"/><path d="M495 294 Q514 298 530 294" stroke="#87564c" stroke-width="2" fill="none"/>
  <path d="M458 267 Q466 281 480 278 M548 278 Q562 281 569 267" stroke="#d0957a" stroke-width="8" opacity=".45" fill="none"/>
  <path d="M478 314 Q513 330 547 312" stroke="#9a6854" stroke-width="3" fill="none" opacity=".18"/>
  <path d="M453 217 Q453 282 470 299" stroke="#fff0da" stroke-width="3" fill="none" opacity=".18"/>
  <path d="M402 1411 Q438 1421 478 1408 M552 1408 Q592 1421 628 1406" stroke="#986650" stroke-width="2" fill="none" opacity=".4"/>
  `);
}

function fabricDefinitions(id: string, fill: string): string {
  return `<defs><linearGradient id="${id}-fabric" x1="0" y1="0" x2="1" y2=".1"><stop stop-color="${fill}"/><stop offset=".38" stop-color="${fill}"/><stop offset="1" stop-color="${fill}"/></linearGradient><linearGradient id="${id}-shade"><stop stop-color="#000" stop-opacity=".12"/><stop offset=".33" stop-color="#fff" stop-opacity=".1"/><stop offset=".72" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient><pattern id="${id}-rib" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M2 0V10" stroke="#fff" stroke-opacity=".12" stroke-width="1.5"/></pattern></defs>`;
}

function top(item: WardrobeItem, id: string): string {
  const type = item.subcategory.toUpperCase();
  const oversized = item.fit.toLowerCase().includes('over');
  const long = /SHIRT|SWEATER|HOODIE|KNIT/.test(type) && !/TSHIRT|T-SHIRT/.test(type);
  const hoodie = type.includes('HOODIE');
  const shirt = type === 'SHIRT';
  const knit = /SWEATER|KNIT/.test(type);
  const path = long
    ? 'M461 383 Q436 390 396 411 L351 451 307 819 Q328 835 354 830 L414 594 408 775 Q512 806 616 775 L610 594 670 830 Q696 835 717 819 L673 451 628 411 Q588 390 563 383 Q547 414 512 416 Q477 414 461 383Z'
    : oversized
      ? 'M459 388 386 413 326 557 Q354 581 393 584 L413 536 402 781 Q512 806 622 781 L611 536 631 584 Q670 581 698 557 L638 413 565 388 Q546 416 512 416 Q478 416 459 388Z'
      : 'M459 388 397 410 340 519 Q365 545 398 550 L420 505 416 761 Q512 783 608 761 L604 505 626 550 Q659 545 684 519 L627 410 565 388 Q546 416 512 416 Q478 416 459 388Z';
  let body = `<path d="${path}" fill="url(#${id}-fabric)" stroke="#292b23" stroke-opacity=".18" stroke-width="2"/><path d="${path}" fill="url(#${id}-shade)"/>`;
  body += `<path d="M459 391 Q511 459 565 391" fill="none" stroke="#000" stroke-opacity=".15" stroke-width="11"/><path d="M462 389 Q511 449 562 389" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3"/>`;
  body += `<path d="M421 545 433 617 424 730 M603 545 591 617 600 730 M451 703 455 748 M571 703 567 748" stroke="#000" stroke-opacity=".12" stroke-width="3" fill="none"/><path d="M442 437 430 506 M582 437 594 506" stroke="#fff" stroke-opacity=".18" stroke-width="3" fill="none"/>`;
  if (long)
    body += `<path d="M311 796 359 807 M665 807 713 796 M412 754 Q512 782 612 754" stroke="#000" stroke-opacity=".13" stroke-width="5" fill="none"/><path d="M361 664 375 694 M649 694 663 664" stroke="#000" stroke-opacity=".12" stroke-width="4" fill="none"/>`;
  else
    body += `<path d="M${oversized ? '333 548 394 572 M630 572 691 548 M408 764 Q512 789 616 764' : '347 512 398 539 M626 539 677 512 M422 748 Q512 770 602 748'}" stroke="#000" stroke-opacity=".14" stroke-width="3" fill="none"/>`;
  if (knit)
    body += `<path d="${path}" fill="url(#${id}-rib)"/><path d="M457 391 Q512 454 567 391" stroke="${color(item)}" stroke-width="17" fill="none"/><path d="M414 752 Q512 777 610 752" stroke="#000" stroke-opacity=".1" stroke-width="18" fill="none"/>`;
  if (shirt)
    body += `<path d="M462 386 486 414 503 448 473 429 450 395 M562 386 538 414 521 448 551 429 574 395" fill="${color(item)}" stroke="#000" stroke-opacity=".2" stroke-width="2"/><path d="M512 418V781" stroke="#000" stroke-opacity=".15" stroke-width="3"/><path d="M518 425V779" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>${[474, 527, 580, 633, 686, 739].map((y) => `<circle cx="510" cy="${y}" r="3" fill="#eee9df"/><circle cx="510" cy="${y}" r=".8" fill="#70695e"/>`).join('')}<path d="M546 474H589V523Q567 540 546 523Z" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="2"/>`;
  if (hoodie)
    body += `<path d="M457 385 Q467 352 512 355 Q557 352 567 385 L547 426 512 448 477 426Z" fill="${color(item)}" stroke="#000" stroke-opacity=".2" stroke-width="3"/><path d="M472 386 Q512 425 552 386" stroke="#000" stroke-opacity=".15" stroke-width="6" fill="none"/><path d="M488 424 485 506 M536 424 539 506" stroke="#e5dfce" stroke-width="4"/><path d="M460 645 442 714 Q512 734 582 714 L564 645Z" stroke="#000" stroke-opacity=".17" stroke-width="3" fill="none"/>`;
  if (item.pattern === 'striped')
    body += `<path d="M${long ? '424' : '429'} 486H595 M425 516H599 M424 546H600 M424 576H600 M424 606H600 M424 636H600 M424 666H600 M424 696H600" stroke="#f0e7d6" stroke-opacity=".62" stroke-width="10" fill="none"/>`;
  return body;
}

function bottom(item: WardrobeItem, id: string): string {
  const shorts = item.subcategory.toUpperCase().includes('SHORT');
  const wide = item.fit.toLowerCase().includes('wide');
  const cargo = item.subcategory.toUpperCase().includes('CARGO');
  const jeans = item.subcategory.toUpperCase().includes('JEAN');
  const shape = shorts
    ? 'M419 745 Q512 765 605 745 L626 987 Q580 1004 532 990 L513 872 492 990 Q444 1004 398 987Z'
    : wide
      ? 'M419 745 Q512 765 605 745 L623 937 639 1368 Q586 1387 527 1369 L513 910 497 1369 Q438 1387 385 1368 L402 937Z'
      : 'M419 745 Q512 765 605 745 L616 899 597 1125 613 1355 Q577 1373 538 1359 L527 1135 513 905 497 1135 486 1359 Q447 1373 411 1355 L427 1125 408 899Z';
  let body = `<path d="${shape}" fill="url(#${id}-fabric)" stroke="#000" stroke-opacity=".18" stroke-width="2"/><path d="${shape}" fill="url(#${id}-shade)"/>`;
  body += `<path d="M418 768 Q512 789 606 768 M513 779V873Q524 883 526 895" stroke="#000" stroke-opacity=".23" stroke-width="3" fill="none"/><path d="M447 777Q452 828 415 847 M577 777Q572 828 609 847" stroke="${jeans ? '#d9c7a4' : '#000'}" stroke-opacity=".32" stroke-width="2.5" fill="none"/><path d="M455 754V780 M569 754V780" stroke="#000" stroke-opacity=".22" stroke-width="8"/><circle cx="512" cy="773" r="5" fill="${jeans ? '#ac9876' : '#645e50'}"/>`;
  if (!shorts)
    body += `<path d="M460 842 452 1052 443 1325 M564 842 572 1052 581 1325" stroke="#fff" stroke-opacity=".1" stroke-width="4" fill="none"/><path d="M431 1063 462 1074 M562 1074 593 1063 M421 1309 478 1319 M546 1319 603 1309" stroke="#000" stroke-opacity=".1" stroke-width="3" fill="none"/>`;
  if (wide)
    body += `<path d="M464 787 460 982 444 1368 M560 787 564 982 580 1368" stroke="#000" stroke-opacity=".16" stroke-width="3" fill="none"/><path d="M389 1348Q443 1367 497 1350 M527 1350Q581 1367 635 1348" stroke="#000" stroke-opacity=".16" stroke-width="3" fill="none"/>`;
  if (cargo)
    body += `<path d="M417 925 474 930 471 1015 413 1009Z M550 930 607 925 611 1009 553 1015Z" stroke="#000" stroke-opacity=".25" stroke-width="2.5" fill="${color(item)}"/><path d="M417 937 447 953 474 942 M550 942 577 953 607 937" stroke="#000" stroke-opacity=".2" stroke-width="3" fill="none"/><circle cx="446" cy="949" r="3" fill="#756e53"/><circle cx="578" cy="949" r="3" fill="#756e53"/>`;
  if (shorts)
    body += `<path d="M402 969Q447 984 494 972 M530 972Q577 984 622 969" stroke="#000" stroke-opacity=".2" stroke-width="4" fill="none"/>`;
  return body;
}

function shoes(item: WardrobeItem, id: string): string {
  const boots = item.subcategory.toUpperCase().includes('BOOT');
  const loafers = item.subcategory.toUpperCase().includes('LOAFER');
  const left = boots
    ? 'M421 1294 489 1300 489 1395 500 1417 Q487 1447 388 1436 L385 1415 411 1372Z'
    : 'M424 1360 Q455 1372 483 1357 L491 1388 505 1419 Q477 1448 383 1433 L385 1411 408 1383Z';
  const right = boots
    ? 'M535 1300 603 1294 613 1372 639 1415 636 1436 Q537 1447 524 1417 L535 1395Z'
    : 'M541 1357 Q569 1372 600 1360 L616 1383 639 1411 641 1433 Q547 1448 519 1419 L533 1388Z';
  let body = `<path d="${left}" fill="${color(item)}" stroke="#222820" stroke-opacity=".35" stroke-width="2"/><path d="${right}" fill="${color(item)}" stroke="#222820" stroke-opacity=".35" stroke-width="2"/><path d="${left}" fill="url(#${id}-shade)"/><path d="${right}" fill="url(#${id}-shade)"/>`;
  body += `<path d="M385 1417Q443 1434 502 1411 L502 1426Q443 1445 384 1434Z M522 1411Q581 1434 639 1417 L640 1434Q581 1445 522 1426Z" fill="${boots || loafers ? '#292b23' : '#e9e5dc'}"/>`;
  if (loafers)
    body += `<path d="M407 1388Q442 1379 483 1392 M541 1392Q582 1379 617 1388" stroke="#000" stroke-opacity=".35" stroke-width="12" fill="none"/><path d="M424 1385H461 M563 1385H600" stroke="#bfaa72" stroke-width="5" fill="none"/><path d="M401 1406Q435 1389 480 1406 M544 1406Q589 1389 623 1406" stroke="#fff" stroke-opacity=".17" stroke-width="2" fill="none"/>`;
  else if (boots)
    body += `<path d="M444 1310V1380 M580 1310V1380" stroke="#000" stroke-opacity=".35" stroke-width="19"/><path d="M421 1312 415 1364 M603 1312 609 1364" stroke="#c6ac8b" stroke-opacity=".45" stroke-width="3" fill="none"/>`;
  else
    body += `<path d="M430 1378 470 1383 M423 1388 474 1393 M419 1398 478 1403 M554 1383 594 1378 M550 1393 601 1388 M546 1403 605 1398" stroke="#f4f0e8" stroke-width="4" stroke-linecap="round"/><path d="M405 1410Q433 1401 464 1414 M560 1414Q591 1401 619 1410" fill="none" stroke="#000" stroke-opacity=".15" stroke-width="2"/>`;
  return body;
}

function glasses(item: WardrobeItem): string {
  const optical = /OPTICAL|ROUND/.test(item.subcategory.toUpperCase());
  const lens = optical ? '#d9d9c0' : '#333b32';
  const frame = color(item);
  return `<path d="M445 237 456 241 M568 241 579 237" fill="none" stroke="${frame}" stroke-width="5"/><path d="M493 243 Q512 234 531 243" fill="none" stroke="${frame}" stroke-width="5"/>${
    optical
      ? `<ellipse cx="476" cy="249" rx="24" ry="21" fill="${lens}" fill-opacity=".15" stroke="${frame}" stroke-width="4"/><ellipse cx="548" cy="249" rx="24" ry="21" fill="${lens}" fill-opacity=".15" stroke="${frame}" stroke-width="4"/>`
      : `<path d="M451 234Q475 229 500 236L497 263Q475 276 455 262Z M524 236Q549 229 573 234L569 262Q549 276 527 263Z" fill="${lens}" fill-opacity=".95" stroke="${frame}" stroke-width="5"/>`
  }
    <path d="M460 238 477 238 461 249 M534 238 551 237 536 250" fill="#fff" opacity=".22"/>`;
}

export function garmentSvg(item: WardrobeItem): string {
  const id = `g-${item.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  const draw =
    item.category === 'TOP'
      ? top(item, id)
      : item.category === 'BOTTOM'
        ? bottom(item, id)
        : item.category === 'SHOES'
          ? shoes(item, id)
          : glasses(item);
  return svg(
    `<title>${escape(item.name)}</title>${fabricDefinitions(id, color(item))}<g data-item-id="${escape(item.id)}">${draw}</g>`,
  );
}

export function composeAvatarSvg(selection: OutfitSelection, items: readonly WardrobeItem[]): string {
  return svg(
    `${inner(baseAvatarSvg())}${getLayers(selection, items)
      .map((item) => `<image width="1024" height="1536" href="${escape(item.processedAsset)}"/>`)
      .join('')}`,
  );
}

export function thumbnailSvg(item: WardrobeItem): string {
  const bounds = {
    TOP: '275 340 474 510',
    BOTTOM: '300 680 424 740',
    SHOES: '328 1230 370 250',
    GLASSES: '420 176 184 138',
  };
  return svg(inner(garmentSvg(item)), bounds[item.category]);
}
export function svgDataUri(value: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
}
