"""
cut_sprites.py — Remove fundo branco de artes geradas (Gemini) e exporta
PNGs transparentes recortados, prontos para o tabuleiro.

Uso:
    python cut_sprites.py entrada1.png entrada2.png ... -o pasta_saida
    python cut_sprites.py pasta_de_entrada -o pasta_saida

Método: marca como fundo apenas os pixels quase-brancos CONECTADOS à borda
da imagem (flood-fill via rotulagem de componentes). Assim, áreas brancas
internas do gato (peito, olhos, dentes) permanecem opacas.

Dependências: Pillow, NumPy, SciPy (mesmas do pipeline da Zebra).
"""

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# Pixels com todos os canais acima deste valor são candidatos a fundo
WHITE_THRESHOLD = 235
# Margem transparente ao redor do sprite recortado (px)
PADDING = 8


def remove_white_background(img: Image.Image) -> Image.Image:
    """Retorna imagem RGBA com o fundo branco (conectado à borda) transparente."""
    rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)
    h, w, _ = rgb.shape

    # Máscara de pixels quase-brancos
    near_white = np.all(rgb >= WHITE_THRESHOLD, axis=2)

    # Rotula regiões brancas conectadas
    labels, _ = ndimage.label(near_white)

    # Coleta os rótulos presentes na borda da imagem (= fundo externo)
    border_labels = np.unique(
        np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]])
    )
    border_labels = border_labels[border_labels != 0]

    background = np.isin(labels, border_labels)

    # Alpha: 0 no fundo, 255 no resto
    alpha = np.where(background, 0, 255).astype(np.uint8)

    # Suaviza a serrilha da borda: pixels de contorno adjacentes ao fundo
    # recebem alpha intermediário proporcional à "brancura"
    edge = ndimage.binary_dilation(background, iterations=1) & ~background
    if edge.any():
        brightness = rgb.mean(axis=2)
        soft = np.clip((255 - brightness) * 2.2, 0, 255).astype(np.uint8)
        alpha[edge] = np.minimum(alpha[edge], np.maximum(soft[edge], 40))

    rgba = np.dstack([rgb, alpha])
    return Image.fromarray(rgba, "RGBA")


def crop_to_content(img: Image.Image, padding: int = PADDING) -> Image.Image:
    """Recorta ao conteúdo opaco, com margem de segurança."""
    alpha = np.asarray(img)[:, :, 3]
    ys, xs = np.nonzero(alpha)
    if len(xs) == 0:
        return img
    x0 = max(int(xs.min()) - padding, 0)
    x1 = min(int(xs.max()) + padding + 1, img.width)
    y0 = max(int(ys.min()) - padding, 0)
    y1 = min(int(ys.max()) + padding + 1, img.height)
    return img.crop((x0, y0, x1, y1))


def process(path: Path, out_dir: Path, rename: dict | None = None) -> Path:
    img = Image.open(path)
    sprite = crop_to_content(remove_white_background(img))
    name = (rename or {}).get(path.name, path.stem + "_sprite")
    out_path = out_dir / f"{name}.png"
    sprite.save(out_path)
    coverage = np.asarray(sprite)[:, :, 3].mean() / 255 * 100
    print(f"  {path.name} -> {out_path.name}  ({sprite.width}x{sprite.height}, {coverage:.0f}% opaco)")
    return out_path


def main() -> None:
    ap = argparse.ArgumentParser(description="Recorta sprites removendo fundo branco")
    ap.add_argument("inputs", nargs="+", help="Arquivos PNG ou uma pasta")
    ap.add_argument("-o", "--out", default="sprites", help="Pasta de saída")
    args = ap.parse_args()

    paths: list[Path] = []
    for item in args.inputs:
        p = Path(item)
        if p.is_dir():
            paths.extend(sorted(p.glob("*.png")))
        elif p.exists():
            paths.append(p)
        else:
            print(f"aviso: {item} não encontrado", file=sys.stderr)

    if not paths:
        sys.exit("nenhuma imagem de entrada")

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Processando {len(paths)} imagem(ns) -> {out_dir}/")
    for p in paths:
        process(p, out_dir)


if __name__ == "__main__":
    main()
