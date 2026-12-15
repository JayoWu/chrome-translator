# Mozilla PDF.js

Vendored browser runtime from [pdfjs-dist 6.5.438](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz), [upstream](https://github.com/mozilla/pdf.js). Apache-2.0, see LICENSE and the included font, CMap and decoder licenses.

npm SHA-512 integrity `vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==`.

Copy legacy/build/pdf.min.mjs and legacy/build/pdf.worker.min.mjs to build/ for browsers without Map.getOrInsertComputed. Include cmaps, standard_fonts, the JS-only JPEG2000/JBIG2 fallback files in wasm and their licenses. The extension builds copy these assets locally to pdfjs/.
