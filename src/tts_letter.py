import sys
import argparse
import torch
import torchaudio as ta
import re
from chatterbox.tts import ChatterboxTTS

parser = argparse.ArgumentParser(description="Chatterbox TTS - zero-shot voice cloning")
parser.add_argument("letter", help="Path to the letter text file")
parser.add_argument("reference", help="Path to the reference audio clip")
parser.add_argument("-o", "--output", default="output.wav", help="Output WAV path (default: output.wav)")
parser.add_argument("--exaggeration", type=float, default=0.5, help="0.3=calm, 0.7+=expressive")
parser.add_argument("--cfg-weight", type=float, default=0.5, help="Lower=slower, higher=closer to ref")
args = parser.parse_args()

device = "mps" if torch.backends.mps.is_available() else "cpu"
map_location = torch.device(device)

torch_load_original = torch.load
def patched_torch_load(*args, **kwargs):
    if "map_location" not in kwargs:
        kwargs["map_location"] = map_location
    return torch_load_original(*args, **kwargs)
torch.load = patched_torch_load

model = ChatterboxTTS.from_pretrained(device=device)

with open(args.letter) as f:
    text = f.read().strip()

sentences = re.split(r'(?<=[.!?])\s+', text)

chunks = []
for s in sentences:
    wav = model.generate(
        s,
        audio_prompt_path=args.reference,
        exaggeration=args.exaggeration,
        cfg_weight=args.cfg_weight,
        temperature=0.5,
    )
    chunks.append(wav)
    chunks.append(torch.zeros(1, int(model.sr * 0.4), device=wav.device))

full = torch.cat(chunks, dim=1)
ta.save(args.output, full, model.sr)
print(f"Done: {full.shape[-1] / model.sr:.1f}s → {args.output}")   
