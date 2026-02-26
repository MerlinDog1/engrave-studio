#!/usr/bin/env python3
"""
Art style processing for engraving-optimized binary black/white output.
Uses exact V8 Pro settings from pro_foundry_v8.py
"""

import cv2
import numpy as np
import subprocess
import os
import sys
from pathlib import Path

# Art style configurations from FOUNDRY_COMPLETE_GUIDE.md
ART_STYLES = {
    'stippling': {
        'name': 'Stippling (Dot Density)',
        'prompt': '''Binary black and white stippling illustration of [SUBJECT]. High-contrast monochrome pointillism. Composed entirely of large, distinct, pure black dots on a pristine white background. Zero grayscale, no shading, no gradients. Threshold effect, digital ink.''',
    },
    'crosshatch': {
        'name': 'Cross-Hatching (Line Density)',
        'prompt': '''Intricate cross-hatched ink illustration of [SUBJECT]. Pure black lines of varying density to create depth. No gray tones, no halftones, no soft shading. Binary black and white only. Traditional etching style, crisply defined fine linework.''',
    },
    'woodcut': {
        'name': 'Woodcut / Linocut',
        'prompt': '''Bold black and white woodcut print of [SUBJECT]. High contrast monochrome with thick, organic black shapes and sharp white negative space. Minimalist aesthetic, no fine textures, no gray. Traditional linocut style, powerful silhouette.''',
    },
    'copperplate': {
        'name': 'Copperplate Engraving',
        'prompt': '''Classic copperplate engraving of [SUBJECT]. Highly detailed precision line work. Pure black ink on a stark white background. No gray, no halftones, no paper texture. Crisply etched fine lines, traditional intaglio print aesthetic.''',
    },
    'mezzotint': {
        'name': 'Mezzotint',
        'prompt': '''Binary black and white mezzotint illustration of [SUBJECT]. Tonal transitions and depth created using dense dithered grain and high-frequency textures. No grayscale pixels. Moody, high-contrast, textured ink style.''',
    },
    'technical': {
        'name': 'Technical Pencil Sketch',
        'prompt': '''Technical draftsman-style line drawing of [SUBJECT]. Crisp, uniform black lines on a white background. No graphite shading, no smudging, no gray. Pure line art, schematic blueprint aesthetic, high detail, binary black and white.''',
    },
    'minimalist': {
        'name': 'Bold Minimalist Logo',
        'prompt': '''Minimalist geometric logo of [SUBJECT]. Thick black strokes, solid black fills, pure white background. Flat vector style, 2D only. No shadows, no gradients, no gray. High contrast, CNC-ready silhouette.''',
    },
    'obsidian': {
        'name': 'Etched Obsidian (Inverted)',
        'prompt': '''Etched obsidian art: fine white crystalline lines on a pure black background of [SUBJECT]. High-detail engraving, luminous white scratches on dark stone. Dark aesthetic, binary black and white (inverted). No gray, no glow.''',
    }
}


def pro_foundry_v8_process(input_path, output_path):
    """
    Exact V8 Pro processing from pro_foundry_v8.py
    """
    print(f"Loading {input_path}...")
    img = cv2.imread(input_path)
    if img is None:
        print("Error: Could not load image.")
        return False
        
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    print(f"Processing at {w}x{h}...")
    
    # 1. Enhance Global Detail (Grayscale) - V8 settings
    print("Enhancing microscopic detail...")
    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(16, 16))
    equalized = clahe.apply(gray)
    
    # 2. Light Smoothing (to fuse pixel noise but keep lines) - V8 settings
    print(f"Smoothing sub-pixel data...")
    gray_smooth = cv2.GaussianBlur(equalized, (3, 3), 0.5)
    
    # Save processed image
    cv2.imwrite(output_path, gray_smooth)
    print(f"V8 processing complete: {output_path}")
    return True


def vectorize_with_vtracer(input_path, output_path, detail_level="2K"):
    """
    VTracer with adjustable detail settings.
    detail_level: "1K" (Standard), "2K" (High), "4K" (Ultra)
    """
    script_dir = os.path.dirname(os.path.abspath(__file__))
    vtracer_path = os.path.join(script_dir, "vtracer.exe")
    
    # Configure VTracer parameters based on detail level
    # Higher detail = lower speckle/thresholds, higher precision
    if detail_level == "16K":
        params = {
            "filter_speckle": "0",
            "path_precision": "5",
            "corner_threshold": "15",
            "splice_threshold": "10"
        }
        print("VTracer settings: Insane Detail (16K)")
    elif detail_level == "8K":
        params = {
            "filter_speckle": "1",
            "path_precision": "4",
            "corner_threshold": "15",
            "splice_threshold": "15"
        }
        print("VTracer settings: Extreme Detail (8K)")
    elif detail_level == "4K":
        params = {
            "filter_speckle": "2",
            "path_precision": "3",
            "corner_threshold": "30",
            "splice_threshold": "30"
        }
        print("VTracer settings: Ultra Detail (4K)")
    elif detail_level == "1K":
        params = {
            "filter_speckle": "4",
            "path_precision": "2",
            "corner_threshold": "60",
            "splice_threshold": "45"
        }
        print("VTracer settings: Standard Detail (1K)")
    else: # 2K / Default
        params = {
            "filter_speckle": "4",
            "path_precision": "2",
            "corner_threshold": "45",
            "splice_threshold": "45"
        }
        print("VTracer settings: High Detail (2K/Default)")
    
    args = [
        vtracer_path,
        "--input", input_path,
        "--output", output_path,
        "--colormode", "bw",
        "--mode", "spline",
        "--filter_speckle", params["filter_speckle"],
        "--path_precision", params["path_precision"],
        "--corner_threshold", params["corner_threshold"],
        "--splice_threshold", params["splice_threshold"]
    ]
    
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"VTracer error: {result.stderr}")
        raise RuntimeError(f"VTracer failed: {result.stderr}")
    
    # Surgical Header Fix - V8 style
    print("Finalizing SVG header and viewBox...")
    with open(output_path, "r") as f:
        svg_text = f.read()
    
    # Get dimensions from processed image for viewBox
    img = cv2.imread(input_path)
    if img is not None:
        h, w = img.shape[:2]
        if 'viewBox="' not in svg_text:
            svg_text = svg_text.replace("<svg ", f'<svg viewBox="0 0 {w} {h}" ')
    
    # Remove any paper-colored background paths - V8 style
    svg_text = svg_text.replace('fill="#FFFFFF"', 'fill="none"')
    svg_text = svg_text.replace('fill="#FEFEFE"', 'fill="none"')
    svg_text = svg_text.replace('fill="#FDFDFD"', 'fill="none"')
    
    # Force white background for preview
    svg_text = svg_text.replace("<svg ", '<svg style="background-color:white" ')

    with open(output_path, "w") as f:
        f.write(svg_text)
    
    print(f"V8 Pro Mission Success: {output_path}")
    return True


def full_engrave_pipeline(input_path, output_svg_path, style_name, detail_level="2K"):
    """Complete engraving pipeline: V8 processing + vectorization."""
    
    if style_name not in ART_STYLES:
        print(f"Error: Unknown style '{style_name}'")
        return False
    
    # Create temp path for processed image
    base_path = Path(output_svg_path)
    processed_path = str(base_path.with_suffix('.processed.png'))
    
    try:
        # Step 1: V8 Pro processing
        if not pro_foundry_v8_process(input_path, processed_path):
            return False
        
        # Step 2: V8 Pro vectorization
        if not vectorize_with_vtracer(processed_path, output_svg_path, detail_level):
            return False
        
        return True
        
    finally:
        # Cleanup temp file
        if os.path.exists(processed_path):
            os.remove(processed_path)


def get_style_prompt(style_name, user_prompt):
    """Get the complete prompt for a style including user description."""
    if style_name not in ART_STYLES:
        return user_prompt
    
    style = ART_STYLES[style_name]
    full_prompt = style['prompt'].replace('[SUBJECT]', user_prompt)
    return full_prompt


if __name__ == "__main__":
    if len(sys.argv) < 4:
        print("Usage: python engrave_styles.py <input> <output.svg> <style> [detail_level]")
        print(f"Available styles: {', '.join(ART_STYLES.keys())}")
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    style = sys.argv[3]
    detail_level = sys.argv[4] if len(sys.argv) > 4 else "2K"
    
    success = full_engrave_pipeline(input_path, output_path, style, detail_level)
    sys.exit(0 if success else 1)
