from PIL import Image, ImageDraw, ImageFont
import os

def create_plate():
    width, height = 800, 200
    # Light grey background
    img = Image.new('RGB', (width, height), color=(240, 240, 240))
    draw = ImageDraw.Draw(img)
    
    # Dark border
    draw.rectangle([10, 10, 790, 190], outline='black', width=5)
    
    text = 'KA03AB1234'
    
    # Attempt to load a standard sans-serif font, fallback to default
    try:
        # Common Windows font path
        font = ImageFont.truetype('arial.ttf', 100)
    except:
        try:
            font = ImageFont.truetype('calibri.ttf', 100)
        except:
            font = ImageFont.load_default()
            print("Warning: Using default font (text may be small).")

    # Calculate text position to center it
    try:
        # Use textbbox for modern Pillow versions
        bbox = draw.textbbox((0, 0), text, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        tx, ty = (width - tw) // 2, (height - th) // 2
    except AttributeError:
        # Fallback for older Pillow versions
        tw, th = draw.textsize(text, font=font)
        tx, ty = (width - tw) // 2, (height - th) // 2

    draw.text((tx, ty), text, fill='black', font=font)
    
    filename = 'sample_plate.png'
    img.save(filename)
    print(f"Successfully created {filename}: {width}x{height}")

if __name__ == "__main__":
    create_plate()
