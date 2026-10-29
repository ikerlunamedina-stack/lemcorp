"use client";

import { cn } from "@/lib/utils";

interface LemcorpLogoProps {
  className?: string;
  /** Altura del logo en píxeles (el ancho se calcula proporcionalmente) */
  size?: number;
}

/**
 * Logo de LEMCORP LOGISTICS — versión estática extraída de la intro.
 * Compuesto por:
 *  1. Carretera en perspectiva (borde gris + asfalto azul + líneas blancas)
 *  2. Wordmark "LEMCORP" (L E M en azul corporativo · C O R P en rojo con halo blanco)
 *  3. Submarca "LOGISTICS" (negro industrial con halo blanco)
 * Fondo 100% transparente. Sin guías de construcción ni trazadores cinéticos.
 * En modo oscuro se envuelve en un chip blanco para que los colores oscuros
 * (azul #003882 y negro #0A0A0A) se vean correctamente.
 */
export function LemcorpLogo({ className, size = 30 }: LemcorpLogoProps) {
  const ratio = 890 / 465;
  const height = size;
  const width = Math.round(size * ratio);
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-md px-1 py-0.5",
        "dark:bg-white/95 dark:shadow-sm",
        className
      )}
    >
      <svg
        width={width}
        height={height}
      viewBox="60 55 890 465"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="LEMCORP LOGISTICS"
      role="img"
    >
      {/* ================================================================
          FASE 2: CARRETERA EN PERSPECTIVA
          ================================================================ */}
      {/* Borde exterior gris/plata (#B8C2CC) */}
      <path
        d="M 484 128 C 662 66, 872 85, 914 198 C 942 274, 875 378, 736 454 L 725 426 C 844 354, 906 262, 882 195 C 846 95, 654 78, 484 128 Z"
        fill="#B8C2CC"
      />
      {/* Cola inferior gris en perspectiva (bajo ICS) */}
      <path
        d="M 584 412 L 710 373 L 736 454 C 684 482, 642 498, 604 512 L 616 446 Z"
        fill="#B8C2CC"
      />
      {/* Triángulo interior gris bajo la C y O de CORP */}
      <path
        d="M 409 334 L 488 310 L 524 338 L 446 355 Z"
        fill="#B8C2CC"
      />
      {/* Asfalto principal azul corporativo (#003882) */}
      <path
        d="M 275 232 C 402 128, 600 80, 756 96 C 855 107, 905 166, 888 242 C 872 316, 808 390, 722 440 L 698 376 L 576 422 L 430 335 C 556 316, 678 282, 742 226 C 788 186, 784 142, 718 128 C 596 102, 418 150, 290 232 Z"
        fill="#003882"
      />
      {/* 7 líneas blancas discontinuas centrales en perspectiva */}
      <g fill="#FFFFFF">
        <path d="M 382 178 C 402 169, 424 160, 446 153 L 449 158 C 427 165, 405 174, 385 183 Z" />
        <path d="M 468 145 C 495 136, 524 128, 552 122 L 555 128 C 527 134, 498 142, 471 151 Z" />
        <path d="M 580 116 C 610 110, 640 106, 668 104 L 670 111 C 642 113, 612 117, 582 123 Z" />
        <path d="M 698 103 C 728 103, 756 106, 780 112 L 777 120 C 754 114, 727 111, 698 111 Z" />
        <path d="M 808 121 C 832 130, 849 144, 859 162 L 849 168 C 840 151, 824 139, 802 130 Z" />
        <path d="M 867 186 C 871 206, 866 229, 853 254 L 840 247 C 852 225, 857 205, 853 188 Z" />
        <path d="M 838 275 C 822 298, 800 320, 774 339 L 760 326 C 785 308, 806 287, 822 265 Z" />
      </g>

      {/* ================================================================
          FASE 3: WORDMARK "LEMCORP"
          ================================================================ */}
      {/* L E M — azul corporativo (#003882) */}
      <path d="M 72 228 H 99 V 302 H 139 V 323 H 72 Z" fill="#003882" />
      <path d="M 149 228 H 219 V 249 H 175 V 265 H 212 V 285 H 175 V 302 H 220 V 323 H 149 Z" fill="#003882" />
      {/* M: 2 barras diagonales // a 64° + cuerpo derecho */}
      <path d="M 222 323 L 264 228 H 288 L 246 323 Z" fill="#003882" />
      <path d="M 254 323 L 296 228 H 318 L 276 323 Z" fill="#003882" />
      <path d="M 276 228 L 301 228 L 323 287 L 344 228 L 371 228 L 371 323 L 346 323 L 346 264 L 329 313 L 314 313 L 294 260 Z" fill="#003882" />

      {/* C O R P — rojo corporativo (#D11218) con halo blanco */}
      <path
        d="M 463 247 C 453 238, 439 233, 423 233 C 395 233, 377 252, 377 276 C 377 300, 395 319, 423 319 C 439 319, 453 313, 463 304 L 448 288 C 441 294, 433 297, 424 297 C 410 297, 402 288, 402 276 C 402 264, 410 255, 424 255 C 433 255, 441 258, 448 264 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path
        d="M 463 247 C 453 238, 439 233, 423 233 C 395 233, 377 252, 377 276 C 377 300, 395 319, 423 319 C 439 319, 453 313, 463 304 L 448 288 C 441 294, 433 297, 424 297 C 410 297, 402 288, 402 276 C 402 264, 410 255, 424 255 C 433 255, 441 258, 448 264 Z"
        fill="#D11218"
      />
      <path
        fillRule="evenodd"
        d="M 516 232 C 547 232, 568 252, 568 276 C 568 300, 547 320, 516 320 C 485 320, 464 300, 464 276 C 464 252, 485 232, 516 232 Z M 516 254 C 501 254, 491 263, 491 276 C 491 289, 501 298, 516 298 C 531 298, 541 289, 541 276 C 541 263, 531 254, 516 254 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path
        fillRule="evenodd"
        d="M 516 232 C 547 232, 568 252, 568 276 C 568 300, 547 320, 516 320 C 485 320, 464 300, 464 276 C 464 252, 485 232, 516 232 Z M 516 254 C 501 254, 491 263, 491 276 C 491 289, 501 298, 516 298 C 531 298, 541 289, 541 276 C 541 263, 531 254, 516 254 Z"
        fill="#D11218"
      />
      <path
        fillRule="evenodd"
        d="M 578 233 H 627 C 648 233, 661 244, 661 261 C 661 274, 653 283, 640 286 L 664 319 H 634 L 614 289 H 603 V 319 H 578 Z M 603 253 V 271 H 624 C 632 271, 637 268, 637 262 C 637 256, 632 253, 624 253 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path
        fillRule="evenodd"
        d="M 578 233 H 627 C 648 233, 661 244, 661 261 C 661 274, 653 283, 640 286 L 664 319 H 634 L 614 289 H 603 V 319 H 578 Z M 603 253 V 271 H 624 C 632 271, 637 268, 637 262 C 637 256, 632 253, 624 253 Z"
        fill="#D11218"
      />
      <path
        fillRule="evenodd"
        d="M 674 233 H 721 C 742 233, 756 245, 756 263 C 756 281, 742 293, 721 293 H 699 V 319 H 674 Z M 699 253 V 274 H 719 C 727 274, 732 269, 732 263 C 732 257, 727 253, 719 253 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path
        fillRule="evenodd"
        d="M 674 233 H 721 C 742 233, 756 245, 756 263 C 756 281, 742 293, 721 293 H 699 V 319 H 674 Z M 699 253 V 274 H 719 C 727 274, 732 269, 732 263 C 732 257, 727 253, 719 253 Z"
        fill="#D11218"
      />

      {/* ================================================================
          FASE 4: SUBMARCA "LOGISTICS" — negro industrial con halo blanco
          ================================================================ */}
      {/* L */}
      <path
        d="M 74 349 H 86 V 372 H 112 V 380 H 74 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M 74 349 H 86 V 372 H 112 V 380 H 74 Z" fill="#0A0A0A" />
      {/* O */}
      <path
        fillRule="evenodd"
        d="M 146 349 H 183 C 187 349, 190 351, 190 356 V 373 C 190 378, 187 380, 183 380 H 146 C 142 380, 139 378, 139 373 V 356 C 139 351, 142 349, 146 349 Z M 151 357 V 372 H 178 V 357 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        fillRule="evenodd"
        d="M 146 349 H 183 C 187 349, 190 351, 190 356 V 373 C 190 378, 187 380, 183 380 H 146 C 142 380, 139 378, 139 373 V 356 C 139 351, 142 349, 146 349 Z M 151 357 V 372 H 178 V 357 Z"
        fill="#0A0A0A"
      />
      {/* G */}
      <path
        d="M 227 349 H 264 C 268 349, 271 351, 271 356 V 358 H 259 V 356 H 232 V 372 H 259 V 367 H 245 V 361 H 271 V 373 C 271 378, 268 380, 264 380 H 227 C 223 380, 220 378, 220 373 V 356 C 220 351, 223 349, 227 349 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M 227 349 H 264 C 268 349, 271 351, 271 356 V 358 H 259 V 356 H 232 V 372 H 259 V 367 H 245 V 361 H 271 V 373 C 271 378, 268 380, 264 380 H 227 C 223 380, 220 378, 220 373 V 356 C 220 351, 223 349, 227 349 Z"
        fill="#0A0A0A"
      />
      {/* I */}
      <path
        d="M 303 349 H 315 V 380 H 303 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M 303 349 H 315 V 380 H 303 Z" fill="#0A0A0A" />
      {/* S */}
      <path
        d="M 354 349 H 391 C 394 349, 397 351, 397 355 V 357 H 385 V 356 H 359 V 361 H 390 C 394 361, 397 363, 397 367 V 373 C 397 378, 394 380, 390 380 H 353 C 349 380, 347 378, 347 374 V 371 H 359 V 373 H 385 V 367 H 354 C 349 367, 347 365, 347 361 V 356 C 347 351, 349 349, 354 349 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M 354 349 H 391 C 394 349, 397 351, 397 355 V 357 H 385 V 356 H 359 V 361 H 390 C 394 361, 397 363, 397 367 V 373 C 397 378, 394 380, 390 380 H 353 C 349 380, 347 378, 347 374 V 371 H 359 V 373 H 385 V 367 H 354 C 349 367, 347 365, 347 361 V 356 C 347 351, 349 349, 354 349 Z"
        fill="#0A0A0A"
      />
      {/* T */}
      <path
        d="M 426 349 H 472 V 357 H 455 V 380 H 443 V 357 H 426 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M 426 349 H 472 V 357 H 455 V 380 H 443 V 357 H 426 Z" fill="#0A0A0A" />
      {/* I */}
      <path
        d="M 502 349 H 514 V 380 H 502 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M 502 349 H 514 V 380 H 502 Z" fill="#0A0A0A" />
      {/* C */}
      <path
        d="M 553 349 H 588 C 592 349, 595 351, 595 356 V 359 H 583 V 357 H 558 V 372 H 583 V 370 H 595 V 373 C 595 378, 592 380, 588 380 H 553 C 549 380, 546 378, 546 373 V 356 C 546 351, 549 349, 553 349 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M 553 349 H 588 C 592 349, 595 351, 595 356 V 359 H 583 V 357 H 558 V 372 H 583 V 370 H 595 V 373 C 595 378, 592 380, 588 380 H 553 C 549 380, 546 378, 546 373 V 356 C 546 351, 549 349, 553 349 Z"
        fill="#0A0A0A"
      />
      {/* S */}
      <path
        d="M 632 349 H 669 C 672 349, 675 351, 675 355 V 357 H 663 V 356 H 637 V 361 H 668 C 672 361, 675 363, 675 367 V 373 C 675 378, 672 380, 668 380 H 631 C 627 380, 625 378, 625 374 V 371 H 637 V 373 H 663 V 367 H 632 C 627 367, 625 365, 625 361 V 356 C 625 351, 627 349, 632 349 Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M 632 349 H 669 C 672 349, 675 351, 675 355 V 357 H 663 V 356 H 637 V 361 H 668 C 672 361, 675 363, 675 367 V 373 C 675 378, 672 380, 668 380 H 631 C 627 380, 625 378, 625 374 V 371 H 637 V 373 H 663 V 367 H 632 C 627 367, 625 365, 625 361 V 356 C 625 351, 627 349, 632 349 Z"
        fill="#0A0A0A"
      />
    </svg>
    </span>
  );
}
