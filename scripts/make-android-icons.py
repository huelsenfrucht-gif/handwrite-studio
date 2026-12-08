"""Android app icons, splash picture and Play Store graphics from the iOS app icon.

Run once after the app icon changes (needs Pillow):
    python3 scripts/make-android-icons.py

Writes:
  android/app/src/main/res/mipmap-*/ic_launcher*.png   launcher icons (legacy + adaptive layers)
  android/app/src/main/res/drawable/splash_icon.png     icon on the start screen (Android 11 and older)
  appstore/android/icon-512.png                          Play Store icon (512 x 512)
  appstore/android/feature-graphic.png                   Play Store feature graphic (1024 x 500)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
RES = ROOT / 'android/app/src/main/res'
STORE = ROOT / 'appstore/android'
PAPER, INK, MUTED = (244, 243, 239), (28, 29, 33), (110, 108, 102)
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

icon = Image.open(SRC).convert('RGBA')
# The source has a faint darker rim; the inner 94 % is the clean picture.
w = icon.width
cut = round(w * .03)
clean = icon.crop((cut, cut, w - cut, w - cut))


def rounded(img: Image.Image, radius: float) -> Image.Image:
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.width - 1, img.height - 1), radius=round(img.width * radius), fill=255)
    out = img.copy()
    out.putalpha(mask)
    return out


def circle(img: Image.Image) -> Image.Image:
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).ellipse((0, 0, img.width - 1, img.height - 1), fill=255)
    out = img.copy()
    out.putalpha(mask)
    return out


for name, f in DENSITIES.items():
    folder = RES / f'mipmap-{name}'
    folder.mkdir(parents=True, exist_ok=True)
    legacy = round(48 * f)
    rounded(clean.resize((legacy, legacy), Image.LANCZOS), .22).save(folder / 'ic_launcher.png')
    circle(clean.resize((legacy, legacy), Image.LANCZOS)).save(folder / 'ic_launcher_round.png')
    # Adaptive icon (Android 8+): 108 dp layers, of which the launcher shows the middle 72 dp in its own shape.
    # Foreground: the whole picture in 76 dp, so the round mask cuts only plain colour. Background: the
    # picture again, blurred, for the edges that appear when the launcher moves the layers.
    full = round(108 * f)
    fg = Image.new('RGBA', (full, full), (0, 0, 0, 0))
    inner = round(76 * f)
    fg.paste(clean.resize((inner, inner), Image.LANCZOS), ((full - inner) // 2, (full - inner) // 2))
    fg.save(folder / 'ic_launcher_foreground.png')
    clean.resize((full, full), Image.LANCZOS).filter(ImageFilter.GaussianBlur(full / 12)).convert('RGB').save(folder / 'ic_launcher_background.png')

# Start screen on older Android versions: paper with the icon in the middle (drawable/splash.xml).
rounded(clean.resize((288, 288), Image.LANCZOS), .22).save(RES / 'drawable/splash_icon.png')

STORE.mkdir(parents=True, exist_ok=True)
# Play Store icon: square, 512 px, no transparency (Google Play rounds the corners itself).
clean.resize((512, 512), Image.LANCZOS).convert('RGB').save(STORE / 'icon-512.png')


def font(size: int, serif: bool) -> ImageFont.FreeTypeFont:
    names = ['/System/Library/Fonts/Supplemental/Georgia.ttf', '/System/Library/Fonts/NewYork.ttf'] if serif else ['/System/Library/Fonts/SFNS.ttf', '/System/Library/Fonts/Helvetica.ttc']
    for n in names:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            continue
    return ImageFont.load_default()


# Feature graphic: calm „Graphit & Papier“ design, icon left, name and claim right.
fg = Image.new('RGB', (1024, 500), PAPER)
d = ImageDraw.Draw(fg)
for y in range(70, 500, 46):
    d.line((0, y, 1024, y), fill=(226, 223, 216), width=2)
fg.paste(rounded(clean.resize((260, 260), Image.LANCZOS), .22), (90, 120), rounded(clean.resize((260, 260), Image.LANCZOS), .22))
d.text((410, 165), 'Handwritten', font=font(84, True), fill=INK)
d.text((414, 280), 'Deine Worte. Deine Handschrift.', font=font(36, False), fill=MUTED)
fg.save(STORE / 'feature-graphic.png')
print('Android icons and Play Store graphics written.')
