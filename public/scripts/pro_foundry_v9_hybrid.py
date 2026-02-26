import os
import cv2
import numpy as np
import subprocess
import re
import argparse
from pathlib import Path

def process_tile_v9(img_tile, output_svg, upscale=4):
    """Processes a single tile using the V9 dual-channel strategy."""
    gray = cv2.cvtColor(img_tile, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=4.0, tileGridSize=(8,8))
    enhanced = clahe.apply(gray)
    
    _, deep = cv2.threshold(enhanced, 100, 255, cv2.THRESH_BINARY_INV)
    _, fine = cv2.threshold(enhanced, 180, 255, cv2.THRESH_BINARY_INV)
    
    h, w = gray.shape
    dual_map = np.full((h, w, 3), 255, dtype=np.uint8)
    dual_map[deep > 0] = [0, 0, 0] 
    dual_map[(fine > 0) & (deep == 0)] = [200, 0, 0] 
    
    dual_big = cv2.resize(dual_map, (w*upscale, h*upscale), interpolation=cv2.INTER_CUBIC)
    
    tmp_png = f"tmp_tile_{os.getpid()}.png"
    cv2.imwrite(tmp_png, dual_big)
    
    subprocess.run([
        "vtracer", "--input", tmp_png, "--output", output_svg,
        "--colormode", "color", "--mode", "spline",
        "--filter_speckle", "2", "--path_precision", "3",
        "--corner_threshold", "30", "--splice_threshold", "30"
    ], check=True)
    
    if os.path.exists(tmp_png): os.remove(tmp_png)
    
    # Unify colors to black in the SVG
    with open(output_svg, "r") as f:
        svg_text = f.read()
    svg_text = re.sub(r'fill="#[A-Fa-f0-9]{6}"', 'fill="#000000"', svg_text)
    # Background cleanup
    svg_text = svg_text.replace('fill="#000000"', 'fill="none"', 1)
    svg_text = svg_text.replace('fill="#FFFFFF"', 'fill="none"')
    with open(output_svg, "w") as f:
        f.write(svg_text)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--tiles", type=int, default=3)
    args = parser.parse_args()
    
    img = cv2.imread(args.input)
    h, w, _ = img.shape
    tile_w = w // args.tiles
    
    temp_dir = Path("v9_tiles")
    temp_dir.mkdir(exist_ok=True)
    
    svg_parts = []
    upscale = 4
    
    for i in range(args.tiles):
        x_start = i * tile_w
        x_end = (i + 1) * tile_w if i < args.tiles - 1 else w
        tile = img[:, x_start:x_end]
        
        tile_svg = temp_dir / f"tile_{i}.svg"
        print(f"Processing tile {i+1}/{args.tiles}...")
        process_tile_v9(tile, str(tile_svg), upscale)
        
        with open(tile_svg, "r") as f:
            content = f.read()
        
        # Extract paths
        paths = re.findall(r'<path[^>]*>', content)
        offset_x = x_start * upscale
        group = f'  <g transform="translate({offset_x}, 0)">\n'
        for p in paths:
            group += "    " + p + "\n"
        group += "  </g>\n"
        svg_parts.append(group)

    # Assemble master
    header = f'<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w*upscale} {h*upscale}" style="background-color:white">\n'
    with open(args.output, "w") as f:
        f.write(header)
        f.write("".join(svg_parts))
        f.write("</svg>")
    print(f"V9 Hybrid Success: {args.output}")

if __name__ == "__main__":
    main()
