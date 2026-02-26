#!/usr/bin/env python3
"""
Upscale images using Replicate's Clarity Upscaler API.
https://replicate.com/philz1337x/clarity-upscaler
"""

import argparse
import os
import sys
import time
import base64
import requests
from pathlib import Path


def get_api_key(provided_key: str | None) -> str | None:
    """Get API key from argument first, then environment."""
    if provided_key:
        return provided_key
    return os.environ.get("REPLICATE_API_KEY")


def image_to_data_uri(image_path: str) -> str:
    """Convert image file to base64 data URI."""
    with open(image_path, "rb") as f:
        data = base64.b64encode(f.read()).decode("utf-8")
    ext = Path(image_path).suffix.lower()
    mime = "image/png" if ext == ".png" else "image/jpeg"
    return f"data:{mime};base64,{data}"


def upscale_image(input_path: str, output_path: str, api_key: str, scale_factor: int = 2) -> bool:
    """
    Upscale image using Clarity Upscaler via Replicate API.
    
    Args:
        input_path: Path to input image
        output_path: Path to save upscaled image
        api_key: Replicate API key
        scale_factor: Upscale multiplier (default 2x)
    
    Returns:
        True if successful, False otherwise
    """
    print(f"Upscaling {input_path} ({scale_factor}x)...")
    
    # Convert image to data URI
    image_uri = image_to_data_uri(input_path)
    
    # Create prediction
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    
    payload = {
        "version": "dfad41707589d68ecdccd1dfa600d55a208f9310748e44bfe35b4a6291453d5e",
        "input": {
            "image": image_uri,
            "scale_factor": scale_factor,
            "resemblance": 0.6,
            "creativity": 0.35,
            "prompt": "masterpiece, best quality, highres, high detail, sharp focus, clean lines",
            "negative_prompt": "blurry, noise, artifacts, jpeg artifacts, low quality",
            "num_inference_steps": 18,
            "guidance_scale": 4,
            "output_format": "png"
        }
    }
    
    print("Sending to Clarity Upscaler...")
    response = requests.post(
        "https://api.replicate.com/v1/predictions",
        headers=headers,
        json=payload,
        timeout=30
    )
    
    if response.status_code != 201:
        print(f"Error creating prediction: {response.status_code} - {response.text}")
        return False
    
    prediction = response.json()
    prediction_id = prediction["id"]
    print(f"Prediction started: {prediction_id}")
    
    # Poll for completion
    max_wait = 300  # 5 minutes
    poll_interval = 2
    elapsed = 0
    
    while elapsed < max_wait:
        response = requests.get(
            f"https://api.replicate.com/v1/predictions/{prediction_id}",
            headers=headers,
            timeout=30
        )
        
        if response.status_code != 200:
            print(f"Error polling: {response.status_code}")
            return False
        
        result = response.json()
        status = result["status"]
        
        if status == "succeeded":
            output_url = result["output"]
            if isinstance(output_url, list):
                output_url = output_url[0]
            
            print(f"Downloading upscaled image...")
            img_response = requests.get(output_url, timeout=60)
            if img_response.status_code == 200:
                with open(output_path, "wb") as f:
                    f.write(img_response.content)
                print(f"Upscaled image saved: {output_path}")
                return True
            else:
                print(f"Error downloading: {img_response.status_code}")
                return False
                
        elif status == "failed":
            error = result.get("error", "Unknown error")
            print(f"Upscaling failed: {error}")
            return False
            
        elif status in ["starting", "processing"]:
            print(f"Status: {status}... ({elapsed}s)")
            time.sleep(poll_interval)
            elapsed += poll_interval
        else:
            print(f"Unknown status: {status}")
            time.sleep(poll_interval)
            elapsed += poll_interval
    
    print("Timeout waiting for upscale")
    return False


def main():
    parser = argparse.ArgumentParser(description="Upscale images using Clarity Upscaler")
    parser.add_argument("--input", "-i", required=True, help="Input image path")
    parser.add_argument("--output", "-o", required=True, help="Output image path")
    parser.add_argument("--scale", "-s", type=int, default=2, choices=[2, 4], help="Scale factor (2 or 4)")
    parser.add_argument("--api-key", "-k", help="Replicate API key")
    
    args = parser.parse_args()
    
    api_key = get_api_key(args.api_key)
    if not api_key:
        print("Error: No API key provided.", file=sys.stderr)
        print("Set REPLICATE_API_KEY environment variable or use --api-key", file=sys.stderr)
        sys.exit(1)
    
    success = upscale_image(args.input, args.output, api_key, args.scale)
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
