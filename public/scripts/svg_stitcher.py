import os
import argparse
import re
from PIL import Image

def stitch_svgs(tile_dir, output_path, tile_size, overlap):
    """
    Stitches individual SVG tiles into a master SVG.
    This bypasses the need for a massive 19k pixel bitmap.
    """
    files = [f for f in os.listdir(tile_dir) if f.startswith("tile_") and f.endswith(".svg")]
    
    tile_coords = []
    for f in files:
        match = re.match(r"tile_(\d+)_(\d+)\.svg", f)
        if match:
            y, x = int(match.group(1)), int(match.group(2))
            tile_coords.append((y, x, f))
            
    stride = tile_size - overlap
    
    # SVG Header
    # We need to estimate total size for the viewBox
    max_x = max(c[1] for c in tile_coords)
    max_y = max(c[0] for c in tile_coords)
    total_w = max_x * stride + tile_size
    total_h = max_y * stride + tile_size
    
    # We apply the 4x scaling factor to the viewBox if the tiles were upscaled
    # Assuming V8 4x upscale was used for individual tiles
    scale = 4
    sw = total_w * scale
    sh = total_h * scale
    
    svg_header = f'<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {sw} {sh}" style="background-color:white">\n'
    svg_content = []
    
    for y, x, filename in tile_coords:
        path = os.path.join(tile_dir, filename)
        with open(path, "r") as f:
            content = f.read()
            
        # Extract the path data only (strip svg tags)
        # We look for anything inside <g> or just all <path> tags
        paths = re.findall(r'<path[^>]*>', content)
        
        # Calculate offset in the upscaled coordinate space
        offset_x = x * stride * scale
        offset_y = y * stride * scale
        
        # Wrap this tile's paths in a group with a transform
        group = f'  <g transform="translate({offset_x}, {offset_y})">\n'
        for p in paths:
            # Clean up white backgrounds from vtracer tiles
            if 'fill="#FFFFFF"' in p or 'fill="#FEFEFE"' in p or 'fill="#FDFDFD"' in p:
                continue
            group += "    " + p + "\n"
        group += "  </g>\n"
        svg_content.append(group)
        
    with open(output_path, "w") as f:
        f.write(svg_header)
        f.write("".join(svg_content))
        f.write("</svg>")
    
    print(f"Grand Vector Mosaic saved to {output_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Stitch SVG tiles")
    parser.add_argument("tile_dir", help="Directory containing .svg tiles")
    parser.add_argument("output", help="Output .svg path")
    parser.add_argument("--size", type=int, default=1024, help="Original tile size")
    parser.add_argument("--overlap", type=int, default=128, help="Overlap")
    args = parser.parse_args()
    stitch_svgs(args.tile_dir, args.output, args.size, args.overlap)
