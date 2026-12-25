PDF.js 6.5.438 (Mozilla, Apache-2.0), used by `index.html` to draw the scanned
letters on phones, which cannot show PDFs inside a page.

Copied unmodified from the `pdfjs-dist` npm package: `legacy/build/` (for older
phones) and the image decoders from `wasm/`. The scans need the `jbig2` decoder;
without it their pages come out blank. To update, copy the same files from a
newer version, then check that the scans still show on a phone.
