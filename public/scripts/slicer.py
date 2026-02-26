import os
import argparse
from PIL import Image

def slice_image(input_path, output_dir, tile_size=1024, overlap=128):
    """Slices image into overlapping tiles."""
    img = Image.open(input_path)
    w, h = img.size
    os.makedirs(output_dir, exist_ok=True)
    
    stride = tile_size - overlap
    nx = (w - overlap) // stride + (1 if (w - overlap) % stride != 0 else 0)
    ny = (h - overlap) // stride + (1 if (h - overlap) % stride != 0 else 0)
    
    print(f"Slicing {w}x{h} into {nx}x{ny} tiles with {overlap}px overlap...")
    
    for y in range(ny):
        for x in range(nx):
            left = x * stride
            top = y * stride
            right = min(left + tile_size, w)
            bottom = min(top + tile_size, h)
            
            tile = img.crop((left, top, right, bottom))
            tile_path = os.path.join(output_dir, f"tile_{y}_{x}.png")
            tile.save(tile_path)
            print(f"Saved {tile_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Slice image into overlapping tiles")
    parser.add_argument("input", help="Input image path")
    parser.add_argument("output_dir", help="Output directory")
    parser.add_argument("--size", type=int, default=1024, help="Tile size")
    parser.add_argument("--overlap", type=int, default=128, help="Overlap")
    args = parser.parse_args()
    slice_image(args.input, args.output_dir, args.size, args.overlap)
