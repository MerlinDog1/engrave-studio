import cv2
import numpy as np
import subprocess
import os
import re

def pro_foundry_final_v8(input_path, output_path):
    print(f"Loading {input_path}...")
    img = cv2.imread(input_path)
    if img is None:
        print("Error: Could not load image.")
        return
        
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    
    # 1. Enhance Global Detail (Grayscale)
    print("Enhancing microscopic detail...")
    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(16,16))
    equalized = clahe.apply(gray)
    
    # 2. Cubic Upscale (4x)
    # This ensures the vector engine has sub-pixel resolution for smooth curves.
    print("Upscaling to 8K resolution (Cubic)...")
    upscale = 4
    h, w = equalized.shape
    gray_big = cv2.resize(equalized, (w*upscale, h*upscale), interpolation=cv2.INTER_CUBIC)
    
    # 3. Light Smoothing (to fuse pixel noise but keep lines)
    print("Smoothing sub-pixel data...")
    gray_smooth = cv2.GaussianBlur(gray_big, (3, 3), 0.5)
    
    tmp_png = "v8_master.png"
    cv2.imwrite(tmp_png, gray_smooth)
    
    # 4. SINGLE BLOCK Trace (No Tiling)
    # --colormode bw: Ensures output is pure black and white.
    # --mode spline: Ensures smooth mathematical curves.
    # --filter_speckle 4: Removes tiny digital noise.
    # --path_precision 2: High precision decimal math.
    # vtracer is in the same folder as this script
    script_dir = os.path.dirname(os.path.abspath(__file__))
    vtracer_path = os.path.join(script_dir, "vtracer.exe")
    
    print("VTracer is processing the entire 8K block (approx 2-4 mins)...")
    subprocess.run([
        vtracer_path, 
        "--input", tmp_png, 
        "--output", output_path,
        "--colormode", "bw",
        "--mode", "spline",
        "--filter_speckle", "4",
        "--path_precision", "2",
        "--corner_threshold", "45",
        "--splice_threshold", "45"
    ], check=True)
    
    # 5. Surgical Header Fix
    # We must ensure the viewBox matches the 8K upscale exactly.
    print("Finalizing SVG header and viewBox...")
    with open(output_path, "r") as f:
        svg_text = f.read()
        
    # Standard VTracer output might lack a proper viewBox for high-res viewers.
    # We force the dimensions to be relative and the viewBox to be absolute.
    if 'viewBox="' not in svg_text:
        svg_text = svg_text.replace("<svg ", f'<svg viewBox="0 0 {w*upscale} {h*upscale}" ')
    
    # Remove any paper-colored background paths if they exist
    # (vtracer sometimes adds a white rect at the start)
    # We use a non-destructive replacement to keep the code clean.
    svg_text = svg_text.replace('fill="#FFFFFF"', 'fill="none"')
    svg_text = svg_text.replace('fill="#FEFEFE"', 'fill="none"')
    svg_text = svg_text.replace('fill="#FDFDFD"', 'fill="none"')
    
    # Force the SVG to have a white background style for better Telegram preview
    svg_text = svg_text.replace("<svg ", '<svg style="background-color:white" ')

    with open(output_path, "w") as f:
        f.write(svg_text)
        
    if os.path.exists(tmp_png): os.remove(tmp_png)
    print(f"V8 Pro Mission Success: {output_path}")

if __name__ == "__main__":
    import sys
    if len(sys.argv) < 3:
        print("Usage: python3 pro_foundry_v8.py <input> <output>")
    else:
        pro_foundry_final_v8(sys.argv[1], sys.argv[2])
