import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

// Precomputed Segoe UI Bold 11px glyph outlines ([advanceWidth, absoluteSvgPathD])
// Enables identical Hero SVG kicker updates on Windows, macOS, and Ubuntu CI with zero external deps.
const KICKER_GLYPHS_11PX = {"A":[7.73,"M7.654 0H5.763L5.215 -1.713H2.476L1.934 0H0.054L2.857 -7.702H4.915ZM4.818 -3.045 3.991 -5.634Q3.899 -5.924 3.862 -6.327H3.819Q3.792 -5.989 3.685 -5.656L2.847 -3.045Z"],"B":[7.05,"M0.881 0V-7.702H3.685Q4.974 -7.702 5.667 -7.229Q6.359 -6.757 6.359 -5.897Q6.359 -5.274 5.938 -4.807Q5.516 -4.34 4.861 -4.157V-4.136Q5.683 -4.034 6.174 -3.529Q6.666 -3.024 6.666 -2.299Q6.666 -1.241 5.908 -0.62Q5.151 0 3.84 0ZM2.616 -6.424V-4.598H3.378Q3.916 -4.598 4.224 -4.858Q4.533 -5.119 4.533 -5.575Q4.533 -6.424 3.266 -6.424ZM2.616 -3.309V-1.278H3.556Q4.157 -1.278 4.498 -1.558Q4.839 -1.837 4.839 -2.32Q4.839 -2.782 4.504 -3.045Q4.168 -3.309 3.566 -3.309Z"],"C":[6.86,"M6.402 -0.274Q5.559 0.134 4.2 0.134Q2.428 0.134 1.413 -0.908Q0.397 -1.95 0.397 -3.685Q0.397 -5.532 1.539 -6.682Q2.68 -7.831 4.501 -7.831Q5.629 -7.831 6.402 -7.546V-5.876Q5.629 -6.338 4.641 -6.338Q3.556 -6.338 2.89 -5.656Q2.224 -4.974 2.224 -3.808Q2.224 -2.691 2.852 -2.028Q3.48 -1.364 4.544 -1.364Q5.559 -1.364 6.402 -1.858Z"],"D":[8.11,"M0.881 0V-7.702H3.609Q7.713 -7.702 7.713 -3.948Q7.713 -2.148 6.593 -1.074Q5.473 0 3.609 0ZM2.616 -6.29V-1.407H3.475Q4.603 -1.407 5.245 -2.084Q5.887 -2.761 5.887 -3.926Q5.887 -5.027 5.25 -5.658Q4.614 -6.29 3.464 -6.29Z"],"E":[5.85,"M5.5 0H0.881V-7.702H5.323V-6.29H2.616V-4.576H5.135V-3.169H2.616V-1.407H5.5Z"],"F":[5.72,"M5.333 -6.29H2.616V-4.399H5.113V-2.992H2.616V0H0.881V-7.702H5.333Z"],"G":[7.82,"M7.203 -0.516Q6.075 0.134 4.399 0.134Q2.541 0.134 1.469 -0.894Q0.397 -1.923 0.397 -3.728Q0.397 -5.543 1.568 -6.687Q2.739 -7.831 4.684 -7.831Q5.908 -7.831 6.843 -7.493V-5.865Q5.951 -6.381 4.662 -6.381Q3.583 -6.381 2.903 -5.68Q2.224 -4.979 2.224 -3.808Q2.224 -2.621 2.833 -1.971Q3.443 -1.321 4.479 -1.321Q5.103 -1.321 5.468 -1.499V-3.002H3.926V-4.388H7.203Z"],"H":[8.43,"M7.546 0H5.806V-3.137H2.616V0H0.881V-7.702H2.616V-4.63H5.806V-7.702H7.546Z"],"I":[3.49,"M2.616 0H0.881V-7.702H2.616Z"],"J":[4.9,"M4.093 -3.056Q4.093 -1.509 3.376 -0.688Q2.659 0.134 1.3 0.134Q0.693 0.134 0.177 -0.075V-1.703Q0.623 -1.364 1.176 -1.364Q2.363 -1.364 2.363 -3.126V-7.702H4.093Z"],"K":[7.14,"M7.283 0H5.092L2.847 -3.346Q2.782 -3.443 2.643 -3.771H2.616V0H0.881V-7.702H2.616V-4.061H2.643Q2.707 -4.211 2.857 -4.49L4.984 -7.702H7.052L4.367 -4.028Z"],"L":[5.62,"M5.468 0H0.881V-7.702H2.616V-1.407H5.468Z"],"M":[10.53,"M9.657 0H7.944V-4.608Q7.944 -5.355 8.008 -6.257H7.965Q7.831 -5.548 7.724 -5.237L5.919 0H4.501L2.664 -5.183Q2.589 -5.393 2.422 -6.257H2.374Q2.444 -5.119 2.444 -4.259V0H0.881V-7.702H3.421L4.995 -3.137Q5.183 -2.589 5.269 -2.036H5.301Q5.446 -2.675 5.607 -3.147L7.181 -7.702H9.657Z"],"N":[8.69,"M7.81 0H6.059L2.884 -4.839Q2.605 -5.264 2.498 -5.479H2.476Q2.519 -5.07 2.519 -4.232V0H0.881V-7.702H2.75L5.806 -3.013Q6.016 -2.696 6.193 -2.385H6.214Q6.171 -2.653 6.171 -3.443V-7.702H7.81Z"],"O":[8.34,"M4.136 0.134Q2.481 0.134 1.439 -0.943Q0.397 -2.02 0.397 -3.749Q0.397 -5.575 1.456 -6.703Q2.514 -7.831 4.259 -7.831Q5.908 -7.831 6.926 -6.751Q7.944 -5.672 7.944 -3.905Q7.944 -2.089 6.888 -0.978Q5.833 0.134 4.136 0.134ZM4.211 -6.338Q3.298 -6.338 2.761 -5.653Q2.224 -4.968 2.224 -3.84Q2.224 -2.696 2.761 -2.03Q3.298 -1.364 4.168 -1.364Q5.065 -1.364 5.591 -2.011Q6.118 -2.659 6.118 -3.808Q6.118 -5.006 5.607 -5.672Q5.097 -6.338 4.211 -6.338Z"],"P":[6.76,"M2.616 -2.653V0H0.881V-7.702H3.599Q6.51 -7.702 6.51 -5.248Q6.51 -4.087 5.675 -3.37Q4.839 -2.653 3.443 -2.653ZM2.616 -6.37V-3.969H3.298Q4.684 -3.969 4.684 -5.183Q4.684 -6.37 3.298 -6.37Z"],"Q":[8.34,"M4.136 0.134Q2.481 0.134 1.439 -0.94Q0.397 -2.025 0.397 -3.749Q0.397 -5.57 1.456 -6.703Q2.508 -7.831 4.259 -7.831Q5.908 -7.831 6.923 -6.751Q7.944 -5.677 7.944 -3.905Q7.944 -2.095 6.886 -0.978Q6.848 -0.94 6.816 -0.905Q6.784 -0.87 6.746 -0.838L8.696 1.037H6.268L5.248 0Q4.743 0.134 4.136 0.134ZM4.211 -6.338Q3.303 -6.338 2.761 -5.65Q2.224 -4.968 2.224 -3.84Q2.224 -2.696 2.761 -2.03Q3.298 -1.364 4.168 -1.364Q5.065 -1.364 5.591 -2.009Q6.118 -2.664 6.118 -3.808Q6.118 -5 5.607 -5.672Q5.103 -6.338 4.211 -6.338Z"],"R":[7.18,"M7.342 0H5.35L4.152 -1.982Q4.018 -2.208 3.894 -2.385Q3.771 -2.562 3.644 -2.688Q3.518 -2.814 3.381 -2.882Q3.244 -2.949 3.083 -2.949H2.616V0H0.881V-7.702H3.631Q6.435 -7.702 6.435 -5.607Q6.435 -5.205 6.311 -4.864Q6.188 -4.522 5.962 -4.249Q5.736 -3.975 5.417 -3.776Q5.097 -3.577 4.705 -3.464V-3.443Q4.877 -3.389 5.038 -3.268Q5.199 -3.147 5.35 -2.986Q5.5 -2.825 5.637 -2.64Q5.774 -2.455 5.887 -2.277ZM2.616 -6.402V-4.259H3.368Q3.926 -4.259 4.265 -4.582Q4.608 -4.909 4.608 -5.393Q4.608 -6.402 3.4 -6.402Z"],"S":[6.17,"M0.526 -0.295V-2.014Q0.994 -1.622 1.542 -1.426Q2.089 -1.23 2.648 -1.23Q2.976 -1.23 3.22 -1.289Q3.464 -1.348 3.628 -1.453Q3.792 -1.558 3.873 -1.7Q3.953 -1.842 3.953 -2.009Q3.953 -2.234 3.824 -2.412Q3.695 -2.589 3.472 -2.739Q3.25 -2.89 2.943 -3.029Q2.637 -3.169 2.283 -3.314Q1.38 -3.69 0.937 -4.232Q0.494 -4.775 0.494 -5.543Q0.494 -6.145 0.736 -6.577Q0.978 -7.009 1.394 -7.289Q1.81 -7.568 2.358 -7.699Q2.906 -7.831 3.518 -7.831Q4.12 -7.831 4.584 -7.759Q5.049 -7.686 5.441 -7.536V-5.93Q5.248 -6.064 5.019 -6.166Q4.791 -6.268 4.549 -6.335Q4.308 -6.402 4.069 -6.435Q3.83 -6.467 3.615 -6.467Q3.319 -6.467 3.078 -6.41Q2.836 -6.354 2.669 -6.252Q2.503 -6.15 2.412 -6.008Q2.32 -5.865 2.32 -5.688Q2.32 -5.495 2.422 -5.342Q2.524 -5.188 2.712 -5.052Q2.9 -4.915 3.169 -4.783Q3.438 -4.651 3.776 -4.512Q4.238 -4.318 4.606 -4.101Q4.974 -3.883 5.237 -3.609Q5.5 -3.335 5.64 -2.984Q5.779 -2.632 5.779 -2.165Q5.779 -1.52 5.535 -1.082Q5.291 -0.645 4.872 -0.373Q4.453 -0.102 3.897 0.016Q3.341 0.134 2.723 0.134Q2.089 0.134 1.517 0.027Q0.945 -0.081 0.526 -0.295Z"],"T":[6.45,"M6.29 -6.29H4.093V0H2.353V-6.29H0.167V-7.702H6.29Z"],"U":[7.95,"M7.16 -3.335Q7.16 0.134 3.926 0.134Q0.79 0.134 0.79 -3.255V-7.702H2.53V-3.233Q2.53 -1.364 3.991 -1.364Q5.425 -1.364 5.425 -3.169V-7.702H7.16Z"],"V":[7.34,"M7.294 -7.702 4.641 0H2.675L0.054 -7.702H1.923L3.529 -2.342Q3.658 -1.907 3.685 -1.574H3.717Q3.754 -1.934 3.883 -2.363L5.479 -7.702Z"],"W":[11.05,"M10.957 -7.702 8.921 0H6.999L5.72 -4.941Q5.618 -5.328 5.597 -5.806H5.575Q5.527 -5.28 5.436 -4.941L4.125 0H2.122L0.097 -7.702H1.993L3.078 -2.573Q3.147 -2.245 3.18 -1.692H3.212Q3.233 -2.105 3.368 -2.594L4.764 -7.702H6.623L7.885 -2.53Q7.955 -2.245 8.008 -1.703H8.03Q8.051 -2.127 8.143 -2.562L9.206 -7.702Z"],"X":[7.21,"M7.17 0H5.113L3.787 -2.508Q3.711 -2.648 3.631 -3.024H3.609Q3.572 -2.847 3.432 -2.487L2.1 0H0.032L2.487 -3.851L0.242 -7.702H2.353L3.454 -5.393Q3.583 -5.119 3.685 -4.743H3.706Q3.771 -4.968 3.948 -5.414L5.172 -7.702H7.106L4.796 -3.883Z"],"Y":[6.68,"M6.687 -7.702 4.179 -2.739V0H2.444V-2.707L0 -7.702H1.982L3.223 -4.829Q3.255 -4.748 3.4 -4.2H3.421Q3.491 -4.587 3.588 -4.807L4.85 -7.702Z"],"Z":[6.68,"M6.424 0H0.22V-0.999L4.168 -6.29H0.505V-7.702H6.413V-6.73L2.551 -1.407H6.424Z"],"0":[6.33,"M3.121 0.134Q0.371 0.134 0.371 -3.728Q0.371 -5.731 1.115 -6.781Q1.858 -7.831 3.271 -7.831Q5.957 -7.831 5.957 -3.905Q5.957 -1.95 5.223 -0.908Q4.49 0.134 3.121 0.134ZM3.196 -6.537Q2.095 -6.537 2.095 -3.771Q2.095 -1.166 3.174 -1.166Q4.227 -1.166 4.227 -3.851Q4.227 -6.537 3.196 -6.537Z"],"1":[6.33,"M4.469 -7.874V0H2.777V-5.962Q2.637 -5.838 2.447 -5.728Q2.256 -5.618 2.041 -5.53Q1.826 -5.441 1.595 -5.379Q1.364 -5.317 1.139 -5.291V-6.719Q1.799 -6.913 2.385 -7.213Q2.97 -7.514 3.443 -7.874Z"],"2":[6.33,"M2.304 -1.407H5.57V0H0.446V-0.58Q0.446 -1.171 0.645 -1.641Q0.843 -2.111 1.144 -2.484Q1.445 -2.857 1.802 -3.145Q2.159 -3.432 2.481 -3.663Q2.82 -3.905 3.075 -4.125Q3.33 -4.345 3.505 -4.563Q3.679 -4.78 3.765 -5.003Q3.851 -5.226 3.851 -5.479Q3.851 -5.973 3.572 -6.225Q3.292 -6.478 2.718 -6.478Q1.724 -6.478 0.816 -5.688V-7.181Q1.821 -7.831 3.083 -7.831Q3.668 -7.831 4.133 -7.678Q4.598 -7.525 4.92 -7.24Q5.242 -6.956 5.411 -6.55Q5.581 -6.145 5.581 -5.645Q5.581 -5.113 5.417 -4.7Q5.253 -4.286 4.982 -3.948Q4.71 -3.609 4.356 -3.327Q4.001 -3.045 3.62 -2.782Q3.362 -2.6 3.123 -2.42Q2.884 -2.24 2.702 -2.065Q2.519 -1.891 2.412 -1.724Q2.304 -1.558 2.304 -1.407Z"],"3":[6.33,"M0.628 -0.252V-1.729Q1.402 -1.166 2.433 -1.166Q3.083 -1.166 3.446 -1.445Q3.808 -1.724 3.808 -2.224Q3.808 -2.739 3.36 -3.019Q2.911 -3.298 2.127 -3.298H1.413V-4.598H2.073Q3.577 -4.598 3.577 -5.597Q3.577 -6.537 2.422 -6.537Q1.649 -6.537 0.918 -6.037V-7.423Q1.729 -7.831 2.809 -7.831Q3.991 -7.831 4.649 -7.299Q5.307 -6.768 5.307 -5.919Q5.307 -4.41 3.776 -4.028V-4.001Q4.592 -3.899 5.065 -3.408Q5.538 -2.917 5.538 -2.202Q5.538 -1.123 4.748 -0.494Q3.958 0.134 2.567 0.134Q1.375 0.134 0.628 -0.252Z"],"4":[6.33,"M5.113 -7.702V-2.847H6.037V-1.579H5.113V0H3.566V-1.579H0.209V-2.906Q0.655 -3.405 1.133 -3.999Q1.611 -4.592 2.057 -5.221Q2.503 -5.849 2.887 -6.486Q3.271 -7.122 3.54 -7.702ZM1.729 -2.847H3.566V-5.538Q3.378 -5.188 3.158 -4.831Q2.938 -4.474 2.696 -4.128Q2.455 -3.781 2.208 -3.456Q1.96 -3.131 1.729 -2.847Z"],"5":[6.33,"M0.763 -0.199V-1.649Q1.552 -1.166 2.444 -1.166Q3.115 -1.166 3.494 -1.485Q3.873 -1.805 3.873 -2.353Q3.873 -3.497 2.256 -3.497Q1.66 -3.497 0.881 -3.405L1.171 -7.702H5.248V-6.316H2.465L2.358 -4.775Q2.771 -4.807 3.072 -4.807Q4.259 -4.807 4.931 -4.184Q5.602 -3.561 5.602 -2.508Q5.602 -1.343 4.802 -0.604Q4.001 0.134 2.632 0.134Q1.52 0.134 0.763 -0.199Z"],"6":[6.33,"M5.962 -2.562Q5.962 -1.993 5.763 -1.499Q5.564 -1.004 5.21 -0.642Q4.855 -0.279 4.367 -0.073Q3.878 0.134 3.298 0.134Q2.648 0.134 2.135 -0.107Q1.622 -0.349 1.268 -0.808Q0.913 -1.268 0.725 -1.934Q0.537 -2.6 0.537 -3.443Q0.537 -4.437 0.781 -5.245Q1.026 -6.053 1.48 -6.628Q1.934 -7.203 2.578 -7.517Q3.223 -7.831 4.028 -7.831Q4.92 -7.831 5.414 -7.622V-6.204Q4.829 -6.537 4.136 -6.537Q3.706 -6.537 3.357 -6.37Q3.008 -6.204 2.758 -5.897Q2.508 -5.591 2.366 -5.159Q2.224 -4.727 2.213 -4.195H2.245Q2.793 -4.952 3.862 -4.952Q4.34 -4.952 4.727 -4.78Q5.113 -4.608 5.387 -4.294Q5.661 -3.98 5.812 -3.54Q5.962 -3.099 5.962 -2.562ZM4.302 -2.455Q4.302 -3.695 3.287 -3.695Q3.056 -3.695 2.868 -3.609Q2.68 -3.523 2.546 -3.368Q2.412 -3.212 2.339 -3Q2.267 -2.788 2.267 -2.53Q2.267 -2.245 2.342 -1.998Q2.417 -1.751 2.554 -1.566Q2.691 -1.38 2.879 -1.273Q3.067 -1.166 3.298 -1.166Q3.529 -1.166 3.714 -1.26Q3.899 -1.354 4.031 -1.523Q4.163 -1.692 4.232 -1.931Q4.302 -2.17 4.302 -2.455Z"],"7":[6.33,"M5.876 -6.725Q5.36 -5.795 4.952 -4.982Q4.544 -4.168 4.232 -3.376Q3.921 -2.583 3.701 -1.764Q3.48 -0.945 3.341 0H1.568Q1.719 -0.897 1.966 -1.729Q2.213 -2.562 2.538 -3.344Q2.863 -4.125 3.258 -4.866Q3.652 -5.607 4.093 -6.316H0.516V-7.702H5.876Z"],"8":[6.33,"M0.43 -2.073Q0.43 -2.396 0.524 -2.694Q0.618 -2.992 0.806 -3.247Q0.994 -3.502 1.276 -3.703Q1.558 -3.905 1.939 -4.034Q1.354 -4.324 1.031 -4.778Q0.709 -5.231 0.709 -5.785Q0.709 -6.225 0.894 -6.601Q1.08 -6.977 1.407 -7.251Q1.735 -7.525 2.189 -7.678Q2.643 -7.831 3.18 -7.831Q3.728 -7.831 4.184 -7.678Q4.641 -7.525 4.971 -7.254Q5.301 -6.982 5.484 -6.612Q5.667 -6.241 5.667 -5.806Q5.667 -5.258 5.323 -4.81Q4.979 -4.361 4.372 -4.071Q4.748 -3.942 5.033 -3.741Q5.317 -3.54 5.511 -3.282Q5.704 -3.024 5.801 -2.72Q5.897 -2.417 5.897 -2.089Q5.897 -1.595 5.699 -1.19Q5.5 -0.784 5.137 -0.491Q4.775 -0.199 4.273 -0.038Q3.771 0.124 3.164 0.124Q2.567 0.124 2.065 -0.035Q1.563 -0.193 1.2 -0.483Q0.838 -0.773 0.634 -1.179Q0.43 -1.584 0.43 -2.073ZM2.036 -2.218Q2.036 -1.955 2.116 -1.746Q2.197 -1.536 2.347 -1.391Q2.498 -1.246 2.704 -1.168Q2.911 -1.09 3.169 -1.09Q3.416 -1.09 3.623 -1.171Q3.83 -1.251 3.98 -1.396Q4.13 -1.542 4.216 -1.751Q4.302 -1.96 4.302 -2.218Q4.302 -2.449 4.222 -2.659Q4.141 -2.868 3.991 -3.021Q3.84 -3.174 3.634 -3.266Q3.427 -3.357 3.169 -3.357Q2.927 -3.357 2.718 -3.274Q2.508 -3.19 2.358 -3.037Q2.208 -2.884 2.122 -2.675Q2.036 -2.465 2.036 -2.218ZM2.272 -5.629Q2.272 -5.425 2.344 -5.245Q2.417 -5.065 2.541 -4.933Q2.664 -4.802 2.833 -4.727Q3.002 -4.651 3.19 -4.651Q3.384 -4.651 3.55 -4.727Q3.717 -4.802 3.843 -4.936Q3.969 -5.07 4.042 -5.248Q4.114 -5.425 4.114 -5.629Q4.114 -5.838 4.044 -6.018Q3.975 -6.198 3.848 -6.33Q3.722 -6.461 3.553 -6.537Q3.384 -6.612 3.19 -6.612Q2.986 -6.612 2.817 -6.534Q2.648 -6.456 2.527 -6.324Q2.406 -6.193 2.339 -6.013Q2.272 -5.833 2.272 -5.629Z"],"9":[6.33,"M5.838 -4.222Q5.838 -3.196 5.613 -2.387Q5.387 -1.579 4.955 -1.021Q4.522 -0.462 3.899 -0.164Q3.276 0.134 2.487 0.134Q1.542 0.134 0.859 -0.167V-1.563Q1.466 -1.166 2.32 -1.166Q3.196 -1.166 3.69 -1.762Q4.184 -2.358 4.189 -3.486L4.157 -3.497Q3.647 -2.739 2.605 -2.739Q2.132 -2.739 1.732 -2.917Q1.332 -3.094 1.039 -3.408Q0.747 -3.722 0.583 -4.157Q0.419 -4.592 0.419 -5.113Q0.419 -5.72 0.618 -6.22Q0.816 -6.719 1.174 -7.079Q1.531 -7.439 2.03 -7.635Q2.53 -7.831 3.137 -7.831Q3.765 -7.831 4.265 -7.587Q4.764 -7.342 5.116 -6.88Q5.468 -6.418 5.653 -5.747Q5.838 -5.076 5.838 -4.222ZM4.125 -5.124Q4.125 -5.419 4.05 -5.68Q3.975 -5.94 3.84 -6.128Q3.706 -6.316 3.513 -6.427Q3.319 -6.537 3.088 -6.537Q2.868 -6.537 2.683 -6.44Q2.498 -6.343 2.363 -6.174Q2.229 -6.005 2.154 -5.769Q2.079 -5.532 2.079 -5.258Q2.079 -4.958 2.154 -4.724Q2.229 -4.49 2.366 -4.329Q2.503 -4.168 2.696 -4.085Q2.89 -4.001 3.126 -4.001Q3.352 -4.001 3.534 -4.09Q3.717 -4.179 3.848 -4.329Q3.98 -4.479 4.052 -4.684Q4.125 -4.888 4.125 -5.124Z"],"v":[5.96,"M5.951 -5.5 3.905 0H1.971L0.021 -5.5H1.837L2.793 -2.111Q2.954 -1.536 2.981 -1.133H3.002Q3.04 -1.515 3.201 -2.079L4.179 -5.5Z"],".":[2.98,"M1.472 0.134Q1.053 0.134 0.773 -0.124Q0.494 -0.381 0.494 -0.757Q0.494 -1.144 0.781 -1.391Q1.069 -1.638 1.499 -1.638Q1.934 -1.638 2.21 -1.388Q2.487 -1.139 2.487 -0.757Q2.487 -0.365 2.205 -0.115Q1.923 0.134 1.472 0.134Z"],"-":[4.45,"M3.706 -2.342H0.768V-3.529H3.706Z"],"+":[7.78,"M6.51 -2.605H4.442V-0.537H3.357V-2.605H1.278V-3.695H3.357V-5.774H4.442V-3.695H6.51Z"]," ":[3.03,""],"/":[4.88,"M5.006 -7.702 1.251 1.278H-0.263L3.475 -7.702Z"],"·":[2.98,"M1.472 -2.616Q1.053 -2.616 0.773 -2.874Q0.494 -3.131 0.494 -3.507Q0.494 -3.894 0.781 -4.141Q1.069 -4.388 1.499 -4.388Q1.934 -4.388 2.21 -4.138Q2.487 -3.889 2.487 -3.507Q2.487 -3.115 2.205 -2.865Q1.923 -2.616 1.472 -2.616Z"]};
const DEFAULT_HERO_KICKER_PREFIX = 'DEEPSEEK HARNESS · PLUGIN';

function parseArgs(argv) {
  let target = 'patch';
  let dryRun = false;
  let json = false;
  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--json') json = true;
    else if (!arg.startsWith('-')) target = arg;
    else throw new Error(`Unknown option: ${arg}`);
  }
  return { target, dryRun, json };
}

export function computeNextVersion(current, target = 'patch') {
  const match = SEMVER_RE.exec(current);
  if (!match) throw new Error(`Current version "${current}" is not strict x.y.z semver`);
  if (target === 'sync') return current;
  const [major, minor, patch] = match.slice(1).map(Number);
  if (target === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (target === 'minor') return `${major}.${minor + 1}.0`;
  if (target === 'major') return `${major + 1}.0.0`;
  if (SEMVER_RE.test(target)) return target;
  throw new Error(`Unsupported version bump target "${target}". Use patch|minor|major|sync|x.y.z`);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fmtNum(n) {
  const s = n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}

function translateSvgPath(d, dx, dy) {
  if (!d) return '';
  const tokens = d.match(/[MLHVQZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!tokens) return '';
  const out = [];
  let cmd = '';
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[MLHVQZ]$/i.test(tok)) {
      cmd = tok;
      out.push(cmd);
      i += 1;
      continue;
    }
    if (cmd === 'H') {
      out.push(fmtNum(Number(tok) + dx));
      i += 1;
    } else if (cmd === 'V') {
      out.push(fmtNum(Number(tok) + dy));
      i += 1;
    } else if (cmd === 'M' || cmd === 'L') {
      out.push(`${fmtNum(Number(tokens[i]) + dx)} ${fmtNum(Number(tokens[i + 1]) + dy)}`);
      i += 2;
    } else if (cmd === 'Q') {
      out.push(
        `${fmtNum(Number(tokens[i]) + dx)} ${fmtNum(Number(tokens[i + 1]) + dy)} ${fmtNum(Number(tokens[i + 2]) + dx)} ${fmtNum(Number(tokens[i + 3]) + dy)}`,
      );
      i += 4;
    } else {
      out.push(tok);
      i += 1;
    }
  }
  return out.join(' ').replace(/ ([MLHVQZ]) /g, '$1').replace(/^([MLHVQZ]) /, '$1').replace(/ Z/g, 'Z');
}

export function renderKickerPath(text, { x = 76, y = 59, fill = '#6B6F76', tracking = 1.4 } = {}) {
  let curX = x;
  const parts = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const glyph = KICKER_GLYPHS_11PX[ch] ?? KICKER_GLYPHS_11PX[ch.toUpperCase()] ?? KICKER_GLYPHS_11PX[' '];
    const [adv, d] = glyph;
    if (d) parts.push(translateSvgPath(d, curX, y));
    curX += adv;
    if (i < text.length - 1) curX += tracking;
  }
  return `<path data-version-kicker="${text}" fill="${fill}" d="${parts.join('')}"/>`;
}

export function updateHeroSvgVersion(svgContent, newVersion, prefix = DEFAULT_HERO_KICKER_PREFIX) {
  const taggedRe = /<path\b[^>]*data-version-kicker="([^"]*)"[^>]*fill="(#[0-9A-Fa-f]{6})"[^>]*\/>/;
  const taggedMatch = taggedRe.exec(svgContent);
  if (taggedMatch) {
    const basePrefix = taggedMatch[1].replace(/\s*·\s*v\d+\.\d+\.\d+\s*$/, '').trim() || prefix;
    return svgContent.replace(taggedRe, renderKickerPath(`${basePrefix} · v${newVersion}`, { fill: taggedMatch[2] }));
  }

  const untaggedPathRe = /(<rect\b[^>]*x="56"[^>]*y="50"[^>]*\/>\s*)<path\b[^>]*fill="(#[0-9A-Fa-f]{6})"[^>]*d="[^"]*"\s*\/>/;
  const pathMatch = untaggedPathRe.exec(svgContent);
  if (pathMatch) {
    return svgContent.replace(untaggedPathRe, `$1${renderKickerPath(`${prefix} · v${newVersion}`, { fill: pathMatch[2] })}`);
  }

  const textKickerRe = /(<rect\b[^>]*x="56"[^>]*y="(?:48|50)"[^>]*\/>\s*<text\b[^>]*>)([^<]*)(<\/text>)/;
  const textMatch = textKickerRe.exec(svgContent);
  if (textMatch) {
    const baseText = textMatch[2]
      .replace(/\s*·\s*v\d+\.\d+\.\d+\s*$/, '')
      .replace(/^DEEPSEEK HARNESS PLUGIN$/i, 'DEEPSEEK HARNESS · PLUGIN')
      .trim();
    return svgContent.replace(textKickerRe, `$1${baseText} · v${newVersion}$3`);
  }

  return svgContent;
}

export function updatePreviewSvgVersion(svgContent, newVersion) {
  const taggedTextRe = /(<text\b[^>]*data-version-badge="true"[^>]*>)([^<]*)(<\/text>)/;
  if (taggedTextRe.test(svgContent)) {
    return svgContent.replace(taggedTextRe, (_, open, body, close) => {
      const updated = /v\d+\.\d+\.\d+/.test(body)
        ? body.replace(/v\d+\.\d+\.\d+/, `v${newVersion}`)
        : `v${newVersion} · ${body}`;
      return `${open}${updated}${close}`;
    });
  }

  const taggedGroupRe = /(<g\b[^>]*data-version-badge="true"[^>]*>[\s\S]*?<text\b[^>]*>)([^<]*)(<\/text>[\s\S]*?<\/g>)/;
  if (taggedGroupRe.test(svgContent)) {
    return svgContent.replace(taggedGroupRe, (_, before, body, after) => {
      const updated = /v\d+\.\d+\.\d+/.test(body)
        ? body.replace(/v\d+\.\d+\.\d+/, `v${newVersion}`)
        : `v${newVersion}`;
      return `${before}${updated}${after}`;
    });
  }

  // Inject clean non-overlapping bottom-right gutter pill once if missing
  const vbMatch = /viewBox="\s*\d+\s+\d+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*"/.exec(svgContent);
  if (vbMatch && /<\/svg>\s*$/.test(svgContent)) {
    const w = Number(vbMatch[1]);
    const h = Number(vbMatch[2]);
    const pillW = 50;
    const pillH = 13;
    const x = w - pillW - 10;
    const y = h - pillH - 3;
    const tx = x + pillW / 2;
    const ty = y + 9.2;
    const badge = [
      '  <g data-version-badge="true">',
      `    <rect x="${x}" y="${y}" width="${pillW}" height="${pillH}" rx="6.5" fill="#FFFFFF" fill-opacity="0.92" stroke="#D5DFF8" stroke-width="0.8" />`,
      `    <text x="${tx}" y="${ty}" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="7.6" font-weight="600" fill="#3A7BE0">v${newVersion}</text>`,
      '  </g>',
    ].join('\n');
    return svgContent.replace(/<\/svg>\s*$/, `${badge}\n</svg>\n`);
  }

  return svgContent;
}

export function replaceVersionInMarkdown(content, { pkgName, oldVersion, newVersion }) {
  const unscoped = pkgName.replace(/^@[^/]+\//, '');
  const scopePrefix = pkgName.startsWith('@') ? `${pkgName.slice(1).split('/')[0]}-` : '';
  const packPrefix = `${scopePrefix}${unscoped}`;
  const escUnscoped = escapeRegExp(unscoped);
  const escScopePrefix = escapeRegExp(scopePrefix);
  const escPkg = escapeRegExp(pkgName);
  const escOld = escapeRegExp(oldVersion);

  let next = content;

  // Replace this package's tarball filenames (both legacy unscoped & scoped npm pack names, plus x.y.z placeholder)
  const tgzPattern = scopePrefix
    ? `(?:${escScopePrefix})?${escUnscoped}-(?:\\d+\\.\\d+\\.\\d+|x\\.y\\.z)\\.tgz`
    : `${escUnscoped}-(?:\\d+\\.\\d+\\.\\d+|x\\.y\\.z)\\.tgz`;
  next = next.replace(new RegExp(tgzPattern, 'g'), `${packPrefix}-${newVersion}.tgz`);

  // Replace pinned npm install specs if any
  next = next.replace(new RegExp(`${escPkg}@${escOld}`, 'g'), `${pkgName}@${newVersion}`);

  // Replace GitHub Release download URLs for this repo
  next = next.replace(
    new RegExp(`(${escUnscoped}\\/releases\\/download\\/)v\\d+\\.\\d+\\.\\d+(\\/)`, 'g'),
    `$1v${newVersion}$2`,
  );

  // Replace explicit version callouts such as "(v0.1.5)" or "（v0.1.5）"
  next = next.replace(
    new RegExp(`([\\(\\（])v${escOld}([\\)\\）])`, 'g'),
    `$1v${newVersion}$2`,
  );

  return next;
}

function updateJsonVersion(filePath, newVersion, dryRun) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  let changed = false;
  if (parsed.version !== newVersion) {
    parsed.version = newVersion;
    changed = true;
  }
  if (parsed.packages && parsed.packages[''] && parsed.packages[''].version !== newVersion) {
    parsed.packages[''].version = newVersion;
    changed = true;
  }
  if (changed && !dryRun) {
    fs.writeFileSync(filePath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
  }
  return changed;
}

function main() {
  const { target, dryRun, json } = parseArgs(process.argv.slice(2));
  const pkgPath = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const pkgName = pkg.name;
  const oldVersion = pkg.version;
  const newVersion = computeNextVersion(oldVersion, target);

  const changedFiles = [];

  for (const jsonRel of ['package.json', 'package-lock.json']) {
    const abs = path.join(ROOT, jsonRel);
    if (fs.existsSync(abs) && updateJsonVersion(abs, newVersion, dryRun)) {
      changedFiles.push(jsonRel);
    }
  }

  // Update all READMEs
  const mdFiles = [];
  for (const name of fs.readdirSync(ROOT)) {
    if (/^README(?:\.[A-Za-z-]+)?\.md$/i.test(name)) {
      mdFiles.push(path.join(ROOT, name));
    }
  }
  const i18nDir = path.join(ROOT, '.github', 'i18n');
  if (fs.existsSync(i18nDir)) {
    for (const name of fs.readdirSync(i18nDir)) {
      if (name.startsWith('README.') && name.endsWith('.md')) {
        mdFiles.push(path.join(i18nDir, name));
      }
    }
  }
  for (const mdPath of mdFiles) {
    const raw = fs.readFileSync(mdPath, 'utf8');
    const next = replaceVersionInMarkdown(raw, { pkgName, oldVersion, newVersion });
    if (next !== raw) {
      if (!dryRun) fs.writeFileSync(mdPath, next, 'utf8');
      changedFiles.push(path.relative(ROOT, mdPath).replace(/\\/g, '/'));
    }
  }

  // Update Hero SVGs
  const assetsDir = path.join(ROOT, '.github', 'assets');
  for (const name of ['hero.svg', 'hero-dark.svg', 'hero-en.svg', 'hero-en-dark.svg']) {
    const svgPath = path.join(assetsDir, name);
    if (!fs.existsSync(svgPath)) continue;
    const raw = fs.readFileSync(svgPath, 'utf8');
    const next = updateHeroSvgVersion(raw, newVersion, DEFAULT_HERO_KICKER_PREFIX);
    if (next !== raw) {
      if (!dryRun) fs.writeFileSync(svgPath, next, 'utf8');
      changedFiles.push(path.relative(ROOT, svgPath).replace(/\\/g, '/'));
    }
  }

  // Update Preview SVGs
  const docsDir = path.join(ROOT, 'docs');
  for (const name of ['preview.zh.svg', 'preview.svg']) {
    const svgPath = path.join(docsDir, name);
    if (!fs.existsSync(svgPath)) continue;
    const raw = fs.readFileSync(svgPath, 'utf8');
    const next = updatePreviewSvgVersion(raw, newVersion);
    if (next !== raw) {
      if (!dryRun) fs.writeFileSync(svgPath, next, 'utf8');
      changedFiles.push(path.relative(ROOT, svgPath).replace(/\\/g, '/'));
    }
  }

  const result = { oldVersion, newVersion, dryRun, changedFiles };
  if (json) {
    console.log(JSON.stringify(result));
  } else {
    const prefix = dryRun ? '[bump-version:dry-run]' : '[bump-version]';
    console.log(`${prefix} ${oldVersion} -> ${newVersion} (${changedFiles.length} files)`);
    for (const file of changedFiles) console.log(`  - ${file}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
