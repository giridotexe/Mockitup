"""mockitup backend: serves the app, stores projects, renders print files."""
import base64
import io
import json
import re
import zipfile
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageChops, ImageColor, ImageDraw
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT.parent / "frontend"
PROJECTS = ROOT / "projects"
PROJECTS.mkdir(exist_ok=True)

app = FastAPI(title="mockitup")


class Piece(BaseModel):
    id: str
    name: str
    w: float = Field(gt=0, le=200)  # centimetres
    h: float = Field(gt=0, le=200)
    polygon: list[tuple[float, float]]


class ExportRequest(BaseModel):
    design: dict
    assets: dict[str, str]
    pieces: list[Piece]
    dpi: int = Field(150, ge=72, le=300)
    include_fabric: bool = False


def project_path(name: str) -> Path:
    # only simple names, so a request can never reach outside the projects folder
    if not re.fullmatch(r"[\w\- ]{1,60}", name):
        raise HTTPException(400, "Use letters, numbers, spaces, - or _ (max 60)")
    return PROJECTS / f"{name}.json"


@app.get("/api/projects")
def list_projects():
    files = sorted(PROJECTS.glob("*.json"), key=lambda f: f.stat().st_mtime, reverse=True)
    return [f.stem for f in files]


@app.get("/api/projects/{name}")
def load_project(name: str):
    path = project_path(name)
    if not path.exists():
        raise HTTPException(404, "Project not found")
    return json.loads(path.read_text(encoding="utf-8"))


@app.put("/api/projects/{name}")
def save_project(name: str, data: dict):
    project_path(name).write_text(json.dumps(data), encoding="utf-8")
    return {"saved": name}


def decode_image(data_url: str) -> Image.Image:
    try:
        raw = base64.b64decode(data_url.split(",", 1)[1])
        return Image.open(io.BytesIO(raw)).convert("RGBA")
    except Exception as error:
        raise HTTPException(400, "A layer image could not be read") from error


def fabric(size, design) -> Image.Image:
    top = ImageColor.getrgb(design.get("color", "#ffffff"))
    if not design.get("gradient"):
        return Image.new("RGBA", size, top + (255,))
    bottom = ImageColor.getrgb(design.get("color2", "#000000"))
    ramp = Image.linear_gradient("L").resize(size)  # black at top, white at bottom
    return Image.composite(Image.new("RGBA", size, bottom + (255,)),
                           Image.new("RGBA", size, top + (255,)), ramp)


def render_piece(piece: Piece, request: ExportRequest) -> Image.Image:
    scale = request.dpi / 2.54  # pixels per centimetre
    size = (round(piece.w * scale), round(piece.h * scale))
    if request.include_fabric:
        sheet = fabric(size, request.design)
    else:
        sheet = Image.new("RGBA", size, (0, 0, 0, 0))

    for layer in request.design.get("layers", []):
        if layer.get("piece") != piece.id or not layer.get("visible", True):
            continue
        art = decode_image(request.assets.get(layer["asset"], ""))
        w = min(max(1, round(layer["w"] * scale)), size[0] * 4)
        h = min(max(1, round(layer["h"] * scale)), size[1] * 4)
        art = art.resize((w, h), Image.LANCZOS)
        # the browser rotates clockwise, Pillow rotates anticlockwise
        art = art.rotate(-layer.get("rot", 0), expand=True, resample=Image.BICUBIC)
        placed = Image.new("RGBA", size, (0, 0, 0, 0))
        placed.paste(art, (round(layer["x"] * scale - art.width / 2),
                           round(layer["y"] * scale - art.height / 2)))
        sheet = Image.alpha_composite(sheet, placed)

    # cut away everything outside the pattern outline
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon([(x * scale, y * scale) for x, y in piece.polygon], fill=255)
    sheet.putalpha(ImageChops.multiply(sheet.getchannel("A"), mask))
    return sheet


@app.post("/api/export")
def export(request: ExportRequest):
    buffer = io.BytesIO()
    notes = [f"mockitup export at {request.dpi} DPI", ""]
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for piece in request.pieces:
            image = render_piece(piece, request)
            png = io.BytesIO()
            image.save(png, "PNG", dpi=(request.dpi, request.dpi))
            filename = re.sub(r"[^\w\-]", "_", piece.id)
            archive.writestr(f"{filename}.png", png.getvalue())
            notes.append(f"{piece.name}: {piece.w} x {piece.h} cm")
        archive.writestr("pieces.txt", "\n".join(notes))
    return Response(buffer.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": 'attachment; filename="mockitup.zip"'})


# keep this last so it does not swallow the /api routes
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
