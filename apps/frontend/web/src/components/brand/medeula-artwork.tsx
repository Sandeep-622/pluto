import type { Ref } from "react";

// Reusable vector artwork shared with public/brand/medeula-symbol.svg.
// Shared gradient offsets preserve both finishes when CSS switches their colors.
export function MedeulaArtwork({ prefix, svgRef }: { prefix: string; svgRef: Ref<SVGSVGElement> }) {
  return (
<svg ref={svgRef} width="606" height="532" viewBox="-55 -112 606 532" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id={`${prefix}-shell-edge`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0" stopColor="#36404c" stopOpacity="1" />
      <stop offset="0.22" stopColor="#10161c" stopOpacity="1" />
      <stop offset="0.47" stopColor="#010203" stopOpacity="1" />
      <stop offset="0.85" stopColor="#131b25" stopOpacity="1" />
      <stop offset="1" stopColor="#030508" stopOpacity="1" />
    </linearGradient>
    <linearGradient id={`${prefix}-housing-edge`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0" stopColor="#767f88" stopOpacity="1" />
      <stop offset="0.12" stopColor="#39414b" stopOpacity="1" />
      <stop offset="0.29" stopColor="#080c11" stopOpacity="1" />
      <stop offset="0.51" stopColor="#010203" stopOpacity="1" />
      <stop offset="0.76" stopColor="#101a25" stopOpacity="1" />
      <stop offset="1" stopColor="#020304" stopOpacity="1" />
    </linearGradient>
    <linearGradient id={`${prefix}-perimeter`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0" stopColor="#080b0f" stopOpacity="1" />
      <stop offset="0.22" stopColor="#020304" stopOpacity="1" />
      <stop offset="0.65" stopColor="#010202" stopOpacity="1" />
      <stop offset="1" stopColor="#04070b" stopOpacity="1" />
    </linearGradient>
    <linearGradient id={`${prefix}-perimeter-edge`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0" stopColor="#737d86" stopOpacity="0.8" />
      <stop offset="0.12" stopColor="#212b38" stopOpacity="0.5" />
      <stop offset="0.3" stopColor="#020304" stopOpacity="0" />
      <stop offset="0.65" stopColor="#020304" stopOpacity="0" />
      <stop offset="0.83" stopColor="#364250" stopOpacity="0.25" />
      <stop offset="1" stopColor="#020304" stopOpacity="0" />
    </linearGradient>
    <linearGradient id={`${prefix}-navy`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0.0" stopColor="rgb(3.000000, 11.000000, 67.000000)" />
      <stop offset="0.2" stopColor="rgb(3.000000, 11.000000, 67.000000)" />
      <stop offset="0.37" stopColor="rgb(3.000000, 11.000000, 67.000000)" />
      <stop offset="0.44" stopColor="rgb(3.000000, 11.000000, 67.000000)" />
      <stop offset="0.52" stopColor="rgb(3.000000, 11.000000, 67.000000)" />
      <stop offset="0.57" stopColor="rgb(3.000000, 11.000000, 67.000000)" />
      <stop offset="0.78" stopColor="rgb(3.488372, 12.953488, 69.930233)" />
      <stop offset="1.0" stopColor="rgb(4.000000, 15.000000, 73.000000)" />
    </linearGradient>
    <linearGradient id={`${prefix}-navy-center`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0.0" stopColor="rgb(4.000000, 19.000000, 78.000000)" />
      <stop offset="0.2" stopColor="rgb(4.000000, 19.000000, 78.000000)" />
      <stop offset="0.37" stopColor="rgb(4.000000, 19.000000, 78.000000)" />
      <stop offset="0.44" stopColor="rgb(4.000000, 19.000000, 78.000000)" />
      <stop offset="0.52" stopColor="rgb(4.000000, 19.000000, 78.000000)" />
      <stop offset="0.57" stopColor="rgb(4.000000, 19.000000, 78.000000)" />
      <stop offset="0.78" stopColor="rgb(4.488372, 20.953488, 79.953488)" />
      <stop offset="1.0" stopColor="rgb(5.000000, 23.000000, 82.000000)" />
    </linearGradient>
    <linearGradient id={`${prefix}-face-edge`} x1="0.14280047600158666" y1="0.1388337961126537" x2="0.85680285600952" y2="0.8330027766759222">
      <stop offset="0" stopColor="#172651" stopOpacity="1" />
      <stop offset="0.22" stopColor="#0c1a44" stopOpacity="1" />
      <stop offset="0.5" stopColor="#050b30" stopOpacity="1" />
      <stop offset="0.78" stopColor="#071339" stopOpacity="1" />
      <stop offset="1" stopColor="#102353" stopOpacity="1" />
    </linearGradient>
    <linearGradient id={`${prefix}-connector`} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#182233" stopOpacity="1" />
      <stop offset="0.25" stopColor="#708095" stopOpacity="1" />
      <stop offset="0.37" stopColor="#111c31" stopOpacity="1" />
      <stop offset="0.63" stopColor="#010306" stopOpacity="1" />
      <stop offset="0.83" stopColor="#133b93" stopOpacity="1" />
      <stop offset="1" stopColor="#03070e" stopOpacity="1" />
    </linearGradient>
    <radialGradient id={`${prefix}-cobalt`} cx=".5" cy=".5" r=".5" gradientTransform="matrix(.769230769 0 0 1.111111111 -.294615385 -.225555556)">
      <stop offset="0" stopColor="#164fcc" />
      <stop offset="0.17" stopColor="#103aa3" />
      <stop offset="0.43" stopColor="#061746" />
      <stop offset="0.74" stopColor="#010203" />
      <stop offset="1" stopColor="#010203" />
    </radialGradient>
    <linearGradient id={`${prefix}-glint-left`} x1="0" y1="18" x2="0" y2="93" gradientUnits="userSpaceOnUse">
      <stop offset="0" stopColor="#7b899a" stopOpacity="0" />
      <stop offset="0.23" stopColor="#bdc7d4" stopOpacity="0.68" />
      <stop offset="0.56" stopColor="#9aa8bc" stopOpacity="0.54" />
      <stop offset="0.83" stopColor="#798ca4" stopOpacity="0.3" />
      <stop offset="1" stopColor="#354355" stopOpacity="0" />
    </linearGradient>
    <linearGradient id={`${prefix}-glint-top`} x1="29" y1="2" x2="78" y2="13" gradientUnits="userSpaceOnUse">
      <stop offset="0" stopColor="#8d99a7" stopOpacity="0" />
      <stop offset="0.42" stopColor="#cbd3df" stopOpacity="0.47" />
      <stop offset="0.76" stopColor="#818d9e" stopOpacity="0.13" />
      <stop offset="1" stopColor="#414c60" stopOpacity="0" />
    </linearGradient>
    <linearGradient id={`${prefix}-glint-right`} x1="95" y1="27" x2="97" y2="80" gradientUnits="userSpaceOnUse">
      <stop offset="0" stopColor="#b7c6db" stopOpacity="0" />
      <stop offset="0.4" stopColor="#a3b2c8" stopOpacity="0.36" />
      <stop offset="1" stopColor="#4e6583" stopOpacity="0" />
    </linearGradient>
    <filter id={`${prefix}-shadow`} x="-20%" y="-20%" width="140%" height="150%" colorInterpolationFilters="sRGB">
      <feDropShadow dx="0" dy="2" stdDeviation="1.2" floodColor="#080b14" floodOpacity=".12" />
    </filter>
    <filter id={`${prefix}-inset`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
      <feOffset in="SourceAlpha" dx=".45" dy=".8" result="offset" />
      <feGaussianBlur in="offset" stdDeviation=".7" result="blur" />
      <feComposite in="SourceAlpha" in2="blur" operator="out" result="edge" />
      <feFlood result="shade" floodColor="#00031a" floodOpacity=".26" />
      <feComposite in="shade" in2="edge" operator="in" result="inner" />
      <feMerge>
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="inner" />
      </feMerge>
    </filter>
    <linearGradient id={`${prefix}-link-0`} gradientUnits="userSpaceOnUse" x1="107.0" y1="142.5" x2="115.0" y2="142.5">
      <stop offset="0" stopColor="#182233" />
      <stop offset="0.25" stopColor="#708095" />
      <stop offset="0.37" stopColor="#111c31" />
      <stop offset="0.63" stopColor="#010306" />
      <stop offset="0.83" stopColor="#133b93" />
      <stop offset="1" stopColor="#03070e" />
    </linearGradient>
    <linearGradient id={`${prefix}-link-1`} gradientUnits="userSpaceOnUse" x1="362.0" y1="149.5" x2="370.0" y2="149.5">
      <stop offset="0" stopColor="#182233" />
      <stop offset="0.25" stopColor="#708095" />
      <stop offset="0.37" stopColor="#111c31" />
      <stop offset="0.63" stopColor="#010306" />
      <stop offset="0.83" stopColor="#133b93" />
      <stop offset="1" stopColor="#03070e" />
    </linearGradient>
    <linearGradient id={`${prefix}-link-2`} gradientUnits="userSpaceOnUse" x1="173.48594111455907" y1="104.3315456996908" x2="178.8032434554409" y2="98.3543979003092">
      <stop offset="0" stopColor="#182233" />
      <stop offset="0.25" stopColor="#708095" />
      <stop offset="0.37" stopColor="#111c31" />
      <stop offset="0.63" stopColor="#010306" />
      <stop offset="0.83" stopColor="#133b93" />
      <stop offset="1" stopColor="#03070e" />
    </linearGradient>
    <linearGradient id={`${prefix}-link-3`} gradientUnits="userSpaceOnUse" x1="302.1967565445591" y1="98.6684543003092" x2="307.51405888544093" y2="104.6456020996908">
      <stop offset="0" stopColor="#182233" />
      <stop offset="0.25" stopColor="#708095" />
      <stop offset="0.37" stopColor="#111c31" />
      <stop offset="0.63" stopColor="#010306" />
      <stop offset="0.83" stopColor="#133b93" />
      <stop offset="1" stopColor="#03070e" />
    </linearGradient>
  </defs>
  <g id={`${prefix}-symbol`} data-symbol="">
    <g aria-label="Reflective connector">
      <line x1="111" y1="111" x2="111" y2="174" stroke="#030609" strokeWidth="12" />
      <line x1="111" y1="111" x2="111" y2="174" stroke={`url(#${prefix}-link-0)`} strokeWidth="8" />
      <line x1="111" y1="111" x2="111" y2="174" stroke="#2357b8" strokeWidth="1" />
    </g>
    <g aria-label="Reflective connector">
      <line x1="366" y1="118" x2="366" y2="181" stroke="#030609" strokeWidth="12" />
      <line x1="366" y1="118" x2="366" y2="181" stroke={`url(#${prefix}-link-1)`} strokeWidth="8" />
      <line x1="366" y1="118" x2="366" y2="181" stroke="#2357b8" strokeWidth="1" />
    </g>
    <g aria-label="Reflective connector">
      <line x1="165.28918457" y1="91.6859436" x2="187" y2="111" stroke="#030609" strokeWidth="12" />
      <line x1="165.28918457" y1="91.6859436" x2="187" y2="111" stroke={`url(#${prefix}-link-2)`} strokeWidth="8" />
      <line x1="165.28918457" y1="91.6859436" x2="187" y2="111" stroke="#2357b8" strokeWidth="1" />
    </g>
    <g aria-label="Reflective connector">
      <line x1="315.71081543" y1="92" x2="294" y2="111.3140564" stroke="#030609" strokeWidth="12" />
      <line x1="315.71081543" y1="92" x2="294" y2="111.3140564" stroke={`url(#${prefix}-link-3)`} strokeWidth="8" />
      <line x1="315.71081543" y1="92" x2="294" y2="111.3140564" stroke="#2357b8" strokeWidth="1" />
    </g>
    <g id={`${prefix}-hexagon-1`} data-hexagon="1" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(55.0 0.0) scale(1.15 1.1451307148712295)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(54 -2) scale(1.15 1.1451307148712295)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(56.07 -0.3620000000000001) scale(1.11205 1.1153573162845776)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.49458207814396843" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(61.475 5.56) scale(1.0005 1.0077150290866819)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(71.825 17.026) scale(0.7935 0.7993012389801181)" fill={`url(#${prefix}-navy)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967864" />
      </g>
      <svg x="54" y="-2" width="115" height="126" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
    <g id={`${prefix}-hexagon-2`} data-hexagon="2" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(25.504347826086956 113.00869565217391) scale(0.58 0.6270953914771018)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(25 112) scale(0.58 0.6270953914771018)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(26.044 112.897) scale(0.56086 0.6107909112986972)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.4945820781439684" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(28.77 116.14) scale(0.5046 0.5518439444998496)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(33.99 122.419) scale(0.40019999999999994 0.4377125832510171)" fill={`url(#${prefix}-navy)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967865" />
      </g>
      <svg x="25" y="112" width="58" height="69" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
    <g id={`${prefix}-hexagon-3`} data-hexagon="3" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(394.6695652173913 103.3391304347826) scale(0.77 0.7906854936015631)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(394 102) scale(0.77 0.7906854936015631)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(395.386 103.131) scale(0.7445900000000001 0.7701276707679225)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.4945820781439684" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(399.005 107.22) scale(0.6698999999999999 0.6958032343693756)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(405.935 115.137) scale(0.5313 0.5518984745338911)" fill={`url(#${prefix}-navy)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967864" />
      </g>
      <svg x="394" y="102" width="77" height="87" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
    <g id={`${prefix}-hexagon-4`} data-hexagon="4" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(310.9826086956522 -0.034782608695652195) scale(1.13 1.1451307148712295)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043479" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(310 -2) scale(1.13 1.1451307148712295)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043479" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(312.034 -0.3620000000000001) scale(1.09271 1.1153573162845776)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.4945820781439684" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(317.345 5.56) scale(0.9831 1.0077150290866819)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(327.515 17.026) scale(0.7797 0.7993012389801181)" fill={`url(#${prefix}-navy)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967864" />
      </g>
      <svg x="310" y="-2" width="113" height="126" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
    <g id={`${prefix}-hexagon-5`} data-hexagon="5" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(55.0 171.0) scale(1.15 1.1633073928850584)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(54 169) scale(1.15 1.1633073928850584)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(56.07 170.664) scale(1.11205 1.133061400670047)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.49458207814396843" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(61.475 176.68) scale(1.0005 1.0237105057388514)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(71.825 188.328) scale(0.7935 0.8119885602337708)" fill={`url(#${prefix}-navy)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967864" />
      </g>
      <svg x="54" y="169" width="115" height="128" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
    <g id={`${prefix}-hexagon-6`} data-hexagon="6" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(310.9826086956522 170.96521739130435) scale(1.13 1.1633073928850584)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043479" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(310 169) scale(1.13 1.1633073928850584)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043479" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(312.034 170.664) scale(1.09271 1.133061400670047)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.4945820781439684" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(317.345 176.68) scale(0.9831 1.0237105057388514)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(327.515 188.328) scale(0.7797 0.8119885602337708)" fill={`url(#${prefix}-navy)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967864" />
      </g>
      <svg x="310" y="169" width="113" height="128" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
    <g id={`${prefix}-hexagon-7`} data-hexagon="7" className="hexagon">
      <g aria-label="Shallow extrusion" filter={`url(#${prefix}-shadow)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(183.0 82.0) scale(1.15 1.1451307148712295)" fill="#020304" stroke={`url(#${prefix}-shell-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Rounded black housing">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(182 80) scale(1.15 1.1451307148712295)" fill="#010203" stroke={`url(#${prefix}-housing-edge)`} strokeWidth="0.5652173913043478" />
      </g>
      <g aria-label="Polished perimeter">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(184.07 81.638) scale(1.11205 1.1153573162845776)" fill={`url(#${prefix}-perimeter)`} stroke={`url(#${prefix}-perimeter-edge)`} strokeWidth="0.49458207814396843" />
      </g>
      <g aria-label="Cobalt bevel reflection">
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(189.475 87.56) scale(1.0005 1.0077150290866819)" fill={`url(#${prefix}-cobalt)`} />
      </g>
      <g aria-label="Navy inset" filter={`url(#${prefix}-inset)`}>
        <path d="M50 0 C57 0 61 3 68 7 L86 18 C96 24 100 31 100 44 L100 67 C100 79 96 86 86 92 L64 105 C54 111 47 112 37 106 L14 92 C4 86 0 80 0 67 L0 43 C0 31 4 24 14 18 L36 5 C42 1 46 0 50 0 Z" transform="translate(199.825 99.026) scale(0.7935 0.7993012389801181)" fill={`url(#${prefix}-navy-center)`} stroke={`url(#${prefix}-face-edge)`} strokeWidth="0.7561436672967864" />
      </g>
      <svg x="182" y="80" width="115" height="126" viewBox="0 0 100 110" overflow="visible">
        <path d="M22 15 C8 23 2.5 28 2.5 44 L2.5 66 C2.5 77 4.5 82 10 87" fill="none" stroke={`url(#${prefix}-glint-left)`} strokeWidth="0.65" strokeLinecap="round" />
        <path d="M30 10 L39 5.5 C46 1.7 52 1.8 58 4.2 L76 14" fill="none" stroke={`url(#${prefix}-glint-top)`} strokeWidth="0.62" strokeLinecap="round" />
        <path d="M93 28 C97 33 98 39 98 46 L98 66 C98 72 97 76 95 80" fill="none" stroke={`url(#${prefix}-glint-right)`} strokeWidth="0.5" strokeLinecap="round" />
      </svg>
    </g>
  </g>
</svg>
  );
}
