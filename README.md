# AgnesReads

A single-page web application presenting readings of letters from the family archive of Agnes (morphia? more likely not). The site is designed as a "book" of letters, with each episode containing audio, PDF scans, and transcribed text.

## Structure

```
AgnesReads/
├── index.html          # SPA entry point with episode configuration
├── images/
│   └── agnes_beach.jpg # Fixed background image
├── vendor/pdfjs/       # Draws the PDF scans on phones
├── src/
│   ├── tts_letter.py   # Zero-shot voice synthesis script
│   └── audio/          # Reference audio from memoir DVD
└── season1/
    ├── audio/          # MP3 readings
    ├── pdf/            # Original scanned letters
    ├── text/           # Transcribed text
    └── annotations/    # Published reader notes, one file per letter
```

## Episodes

Each episode is configured in the `EPISODES` array at the top of `index.html`:

```javascript
{
  id: "1942-05-07-agnes-to-all",
  title: "Letter from Agnes to Donald, Edna, and Donna",
  date: "1942-05-07",
  season: 1,
  readers: "Agnes",
  duration: "13 min",
  description: "..."
}
```

The `id` field maps to these files:
- `season1/audio/{id}.mp3`
- `season1/pdf/{id}.pdf`
- `season1/text/{id}.txt`
- `season1/annotations/{id}.json` (only if the letter has notes)

## OCR & Transcription

The text versions of the letters were generated using optical character recognition (OCR) on the scanned PDFs:

- **`qwen3-vl-8b`** — Vision-language model used to read the cursive handwriting from the scans
- Manual revision was applied to correct errors and ensure accuracy

The resulting transcriptions are stored as `.txt` files and displayed on the site alongside the original scanned images.

## Audio Sources

The audio readings are generated using a zero-shot voice synthesis pipeline:

- **`src/tts_letter.py`** — Python script that synthesizes speech from the letter text using zero-shot voice cloning
- **`src/audio/*`** — Introductory audio clips from Agnes's memoir DVD, used as reference samples for the voice model

The synthesized WAV files are encoded to MP3 using ffmpeg:

```bash
ffmpeg -i season1/audio/1942-12-27-agnes-to-don-and-edna.wav \
  -c:a libmp3lame -b:a 96k \
  season1/audio/1942-12-27-agnes-to-don-and-edna.mp3
```

This encodes the WAV to a 96kbps MP3 using the libmp3lame codec.

## Serving

This site is designed for GitHub Pages. Simply push the contents of this directory to a GitHub repository and enable Pages from the settings.