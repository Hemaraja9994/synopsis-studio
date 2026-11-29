# Synopsis Studio

Guided synopsis writing for allied health postgraduates, built for the SRB–YEC-4 Research Orientation at YSAHS, Yenepoya (4 December 2026).

**Live:** https://synopsis-studio-three.vercel.app

## What it does
- **Installable app** (PWA): one-tap install on Android, Windows and Mac (Chrome/Edge); guided "Add to Home Screen" on iPhone. Works offline after the first visit.
- **Write**: 15 synopsis sections as a dossier, with guidance, worked examples for 17 YSAHS programmes, checklists, word-limit meters and an automatic checker for common SRB problems.
- **Import**: drag and drop or photograph handwritten/printed notes, PDFs, Word files. Free on-device OCR (Tesseract; English, Kannada, Malayalam, Hindi, Telugu), PDF text extraction (pdf.js) and Word conversion (mammoth). Headings are detected and blocks are mapped to sections for the student to review.
- **Toolkit**: idea-to-approval pathway, study design picker, statistical test picker, sample size (7 designs), PICO builder, objectives builder, consent form (PIS/ICF) maker, DOI/PubMed reference lookup in Vancouver style, Gantt chart, budget, SRB format and word limits with shareable guideline packs.
- **Export**: A4 PDF (title page, declaration, certificates, contents, numbered pages) and Word .docx; share the PDF to WhatsApp/email from phones; copy text; backups; several synopses per device.

## Privacy
All writing stays on the user's device (IndexedDB). OCR runs in the browser. Only DOI/PubMed lookups and the one-time OCR engine download use the internet.

## Structure
Static site, no build step: `index.html`, `styles.css`, `app.js`, `data.js` (sections, examples), `data-tools.js` (toolkits), `sw.js`, `manifest.webmanifest`, `vendor/` (jsPDF, autotable, JSZip, pdf.js, mammoth, Tesseract.js), `icons/`.

Developed by Hemaraja Nayaka S, Dept. of Audiology & Speech-Language Pathology, Yenepoya Medical College Hospital.
