"""Recorta sprites de pixel art gerados com fundo branco, removendo a sombra
elíptica que o gerador desenha sob as patas.

cut_sprites.py (flood-fill de branco) resolve o fundo mas deixa a sombra, que é
lavanda e não branca. O corte de branco aqui é alto (BG_WHITE) para a pelagem
mais clara ficar abaixo dele: assim um bigode branco que cruza o contorno custa o
bigode, não o corpo.

Sobra separar a sombra do gato, e isso depende do contorno da unidade:

- Contorno fechado (a maioria): o interior do contorno é o sprite. A sombra fica
  fora dele e cai, mesmo encostada nas patas. Acessórios com contorno próprio
  (moeda do Neko, peixe do Bengal) são preservados.
- Contorno pontilhado (Fantasma): o interior vaza e o envelope colapsa. Nesse
  caso vale que a sombra é uma ilha solta — descarta-se cada ilha sem contorno.

O envelope só é aplicado se ele preservar a maior parte do que o corte de branco
já tinha achado; senão o script cai no critério de ilha. ENVELOPE_MIN_KEEP separa
os dois casos com folga: os contornos fechados ficam em ~90% e o Fantasma em 14%.

Uso: python tools/cut_sprites_pixel.py <pasta_entrada> -o <pasta_saida>
"""

import argparse
import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

# Só branco quase-puro conta como fundo. O canvas é 253+ e a pelagem mais clara
# (creme do Ragdoll) fica abaixo disto.
BG_WHITE = 246

# Luminância abaixo disto conta como contorno (o traço é navy, ~30-60).
OUTLINE_LUM = 140

# Fecha as fendas que bigodes claros abrem no contorno ao cruzá-lo. Closing (e
# não dilatação) para tapar o furo sem engordar o traço.
OUTLINE_CLOSE = 9

# Fração do sprite que o envelope precisa preservar para ser considerado válido.
ENVELOPE_MIN_KEEP = 0.55

# Uma ilha é sombra se quase não tiver contorno e for clara. Acessórios soltos
# (moeda, peixe) têm traço próprio e ficam bem acima deste limite.
ISLAND_OUTLINE_FRAC = 0.02
ISLAND_MIN_LUM = 185

MARGIN = 8  # respiro em px ao redor do bbox final


def _luminance(rgb: np.ndarray) -> np.ndarray:
    return rgb @ np.array([0.299, 0.587, 0.114])


def _flood_from_border(passable: np.ndarray) -> np.ndarray:
    h, w = passable.shape
    seen = np.zeros((h, w), dtype=bool)
    dq = deque()

    def push(y: int, x: int) -> None:
        if passable[y, x] and not seen[y, x]:
            seen[y, x] = True
            dq.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)

    while dq:
        y, x = dq.popleft()
        if y > 0:
            push(y - 1, x)
        if y < h - 1:
            push(y + 1, x)
        if x > 0:
            push(y, x - 1)
        if x < w - 1:
            push(y, x + 1)
    return seen


def _closing(mask: np.ndarray, size: int) -> np.ndarray:
    img = Image.fromarray((mask * 255).astype(np.uint8))
    img = img.filter(ImageFilter.MaxFilter(size)).filter(ImageFilter.MinFilter(size))
    return np.array(img) > 127


def _labels(mask: np.ndarray) -> tuple[np.ndarray, int]:
    h, w = mask.shape
    lab = np.zeros((h, w), dtype=np.int32)
    cur = 0
    for sy in range(h):
        for sx in range(w):
            if not mask[sy, sx] or lab[sy, sx]:
                continue
            cur += 1
            lab[sy, sx] = cur
            dq = deque([(sy, sx)])
            while dq:
                y, x = dq.popleft()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = cur
                        dq.append((ny, nx))
    return lab, cur


def _drop_shadow_islands(keep: np.ndarray, lum: np.ndarray) -> np.ndarray:
    outline = lum < OUTLINE_LUM
    lab, n = _labels(keep)
    out = keep.copy()
    for i in range(1, n + 1):
        comp = lab == i
        if outline[comp].mean() < ISLAND_OUTLINE_FRAC and lum[comp].mean() > ISLAND_MIN_LUM:
            out &= ~comp
    return out


def sprite_mask(rgb: np.ndarray) -> np.ndarray:
    lum = _luminance(rgb.astype(float))

    keep = ~_flood_from_border(lum > BG_WHITE)
    if not keep.any():
        return keep

    envelope = ~_flood_from_border(~_closing(lum < OUTLINE_LUM, OUTLINE_CLOSE))
    if (keep & envelope).sum() / keep.sum() >= ENVELOPE_MIN_KEEP:
        keep &= envelope

    return _drop_shadow_islands(keep, lum)


def cut(path: str) -> Image.Image | None:
    im = Image.open(path).convert("RGBA")
    rgb = np.array(im.convert("RGB"))

    keep = sprite_mask(rgb)
    if not keep.any():
        return None

    out = np.array(im)
    out[:, :, 3] = np.where(keep, 255, 0)

    ys, xs = np.where(keep)
    y0 = max(ys.min() - MARGIN, 0)
    y1 = min(ys.max() + 1 + MARGIN, keep.shape[0])
    x0 = max(xs.min() - MARGIN, 0)
    x1 = min(xs.max() + 1 + MARGIN, keep.shape[1])
    return Image.fromarray(out).crop((x0, y0, x1, y1))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("entrada")
    ap.add_argument("-o", "--saida", required=True)
    args = ap.parse_args()

    os.makedirs(args.saida, exist_ok=True)
    names = sorted(
        n for n in os.listdir(args.entrada)
        if n.lower().endswith((".png", ".jpg", ".jpeg")) and not n.startswith("_")
    )
    if not names:
        print(f"nenhuma imagem em {args.entrada}")
        return 1

    for name in names:
        src = os.path.join(args.entrada, name)
        sprite = cut(src)
        if sprite is None:
            print(f"  {name:24s} FALHOU (nada sobrou)")
            continue
        dst = os.path.join(args.saida, os.path.splitext(name)[0] + ".png")
        sprite.save(dst)
        before = Image.open(src).size
        print(f"  {name:24s} {before[0]}x{before[1]} -> {sprite.size[0]}x{sprite.size[1]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
